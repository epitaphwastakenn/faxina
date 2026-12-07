package app.faxina.mobile

import android.app.Application
import android.content.IntentSender
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import app.faxina.mobile.analysis.Grouping
import app.faxina.mobile.data.Access
import app.faxina.mobile.data.AppsRepository
import app.faxina.mobile.data.FeatureCache
import app.faxina.mobile.data.MediaRepository
import app.faxina.mobile.data.PhotoAnalyzer
import app.faxina.mobile.data.Trash
import app.faxina.mobile.model.AppEntry
import app.faxina.mobile.model.Finding
import app.faxina.mobile.model.MediaAccess
import app.faxina.mobile.model.MediaItem
import app.faxina.mobile.model.MediaKind
import app.faxina.mobile.model.PhotoGroup
import app.faxina.mobile.model.StorageSummary
import app.faxina.mobile.util.formatBytes
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class ScanProgress(val stage: String, val done: Int = 0, val total: Int = 0)

data class UiState(
    val access: MediaAccess = MediaAccess.None,
    val allFiles: Boolean = false,
    val usageAccess: Boolean = false,
    val storage: StorageSummary? = null,
    val scanning: Boolean = false,
    val progress: ScanProgress? = null,
    val scannedAt: Long = 0,
    val duplicates: List<PhotoGroup> = emptyList(),
    val similar: List<PhotoGroup> = emptyList(),
    val lists: Map<Finding, List<MediaItem>> = emptyMap(),
    val apps: List<AppEntry>? = null,
    val appsLoading: Boolean = false,
    val trash: List<MediaItem> = emptyList(),
    val selection: Map<Finding, Set<Long>> = emptyMap(),
    val trashSelection: Set<Long> = emptySet(),
    val message: String? = null
) {
    fun groups(f: Finding): List<PhotoGroup> = when (f) {
        Finding.Duplicates -> duplicates
        Finding.Similar -> similar
        else -> emptyList()
    }

    fun items(f: Finding): List<MediaItem> = if (f.grouped) groups(f).flatMap { it.items } else lists[f].orEmpty()

    fun savings(f: Finding): Long = if (f.grouped) groups(f).sumOf { it.extraSize } else items(f).sumOf { it.size }

    fun count(f: Finding): Int = if (f.grouped) groups(f).sumOf { it.extras.size } else items(f).size

    fun selected(f: Finding): Set<Long> = selection[f].orEmpty()

    fun selectedItems(f: Finding): List<MediaItem> {
        val ids = selected(f)
        return items(f).filter { it.id in ids }.distinctBy { it.id }
    }

    val totalSavings: Long get() {
        val seen = HashMap<Long, Long>()
        for (f in Finding.entries) {
            val list = if (f.grouped) groups(f).flatMap { it.extras } else items(f)
            for (m in list) seen[m.id] = m.size
        }
        return seen.values.sum()
    }

    val unusedApps: List<AppEntry> get() {
        val cutoff = System.currentTimeMillis() - 30L * 86_400_000L
        return apps.orEmpty().filter { !it.system && it.lastUsed in 1 until cutoff }
    }
}

sealed interface DeleteStep {
    data class System(val sender: IntentSender) : DeleteStep
    data class Done(val freed: Long, val failed: Int) : DeleteStep
    data class Confirm(val count: Int, val size: Long, val hasTrash: Boolean, val alsoMedia: Boolean) : DeleteStep
}

class MainViewModel(app: Application) : AndroidViewModel(app) {
    private val context get() = getApplication<Application>()
    private val media = MediaRepository(app)
    private val analyzer = PhotoAnalyzer(app, FeatureCache(app.filesDir))
    private val appsRepo = AppsRepository(app)

    private val _state = MutableStateFlow(UiState())
    val state: StateFlow<UiState> = _state.asStateFlow()

    private enum class Pending { Trash, Restore, Purge }
    private var pending: Pair<Pending, List<MediaItem>>? = null

    fun refreshAccess() {
        val access = Access.media(context)
        val allFiles = Access.allFiles(context)
        val usage = appsRepo.hasUsageAccess()
        val before = _state.value
        _state.update { it.copy(access = access, allFiles = allFiles, usageAccess = usage) }
        if (access != MediaAccess.None && !before.scanning && (before.scannedAt == 0L || before.access != access || before.allFiles != allFiles)) scan()
        if (before.apps != null && before.usageAccess != usage) loadApps()
    }

    fun scan() {
        if (_state.value.scanning) return
        viewModelScope.launch {
            _state.update { it.copy(scanning = true, progress = ScanProgress("Lendo fotos e vídeos")) }
            try {
                runScan()
            } finally {
                _state.update { it.copy(scanning = false, progress = null, scannedAt = System.currentTimeMillis()) }
            }
            loadTrash()
        }
    }

    private suspend fun runScan() = withContext(Dispatchers.Default) {
        val images = media.images()
        val videos = media.videos()
        val audio = media.audioBytes()
        val (total, free) = Access.storage(context)
        val appsTotal = _state.value.apps?.takeIf { _state.value.usageAccess }?.sumOf { it.total }
        _state.update { it.copy(storage = StorageSummary(total, free, images.sumOf { m -> m.size }, videos.sumOf { m -> m.size }, audio, appsTotal)) }

        val lists = HashMap<Finding, List<MediaItem>>()
        val screenshot = Regex("screenshot|captura|screen_shot|scrnshot", RegexOption.IGNORE_CASE)
        val received = Regex("whatsapp|telegram|messenger|signal|instagram", RegexOption.IGNORE_CASE)
        lists[Finding.Screenshots] = images.filter { screenshot.containsMatchIn(it.bucket) || screenshot.containsMatchIn(it.path) || screenshot.containsMatchIn(it.name) }.sortedBy { it.dateTaken }
        lists[Finding.Received] = images.filter { received.containsMatchIn(it.path) || received.containsMatchIn(it.bucket) }.sortedByDescending { it.size }
        lists[Finding.LargeVideos] = videos.filter { it.size >= 50L * 1024 * 1024 }
        if (_state.value.allFiles) {
            lists[Finding.LargeFiles] = media.largeFiles(100L * 1024 * 1024)
            lists[Finding.Apks] = media.apks()
            lists[Finding.OldDownloads] = media.oldDownloads(System.currentTimeMillis() - 90L * 86_400_000L)
        }
        _state.update { it.copy(lists = lists.toMap()) }

        _state.update { it.copy(progress = ScanProgress("Procurando cópias idênticas")) }
        val candidates = images.filter { it.size > 0 }.groupBy { it.size }.values.filter { it.size > 1 }
        val duplicates = ArrayList<PhotoGroup>()
        for (sameSize in candidates) {
            val byHash = sameSize.mapNotNull { item -> media.md5(item.uri)?.let { it to item } }.groupBy({ it.first }, { it.second })
            for (group in byHash.values) {
                if (group.size < 2) continue
                val sorted = group.sortedWith(compareBy<MediaItem> { it.dateTaken }.thenBy { it.name.length })
                duplicates += PhotoGroup(sorted, sorted.first().id)
            }
        }
        duplicates.sortByDescending { it.extraSize }
        val dupExtras = duplicates.flatMap { g -> g.extras.map { it.id } }.toSet()
        _state.update { s -> s.copy(duplicates = duplicates, selection = s.selection + (Finding.Duplicates to dupExtras)) }

        _state.update { it.copy(progress = ScanProgress("Analisando fotos", 0, images.size)) }
        var lastShown = 0
        val features = analyzer.analyze(images) { done ->
            if (done - lastShown >= 25 || done == images.size) {
                lastShown = done
                _state.update { it.copy(progress = ScanProgress("Analisando fotos", done, images.size)) }
            }
        }
        _state.update { it.copy(progress = ScanProgress("Comparando fotos parecidas")) }
        val byId = images.associateBy { it.id }
        val shots = lists[Finding.Screenshots].orEmpty().map { it.id }.toSet()
        val similar = Grouping.similar(features.filter { it.id !in dupExtras })
            .map { group -> PhotoGroup(group.mapNotNull { byId[it.id] }, group.first().id) }
            .filter { it.items.size >= 2 }
        val blurry = Grouping.blurry(features.filter { it.id !in shots && it.id !in dupExtras }).mapNotNull { byId[it.id] }
        _state.update { it.copy(similar = similar, lists = it.lists + (Finding.Blurry to blurry)) }
    }

    fun loadApps() {
        if (_state.value.appsLoading) return
        viewModelScope.launch {
            _state.update { it.copy(appsLoading = true, usageAccess = appsRepo.hasUsageAccess()) }
            val apps = try { appsRepo.load() } catch (e: Exception) { emptyList() }
            _state.update { s ->
                val storage = s.storage?.copy(apps = if (s.usageAccess) apps.sumOf { it.total } else null)
                s.copy(apps = apps, appsLoading = false, storage = storage)
            }
        }
    }

    fun loadTrash() {
        if (!Trash.supported) return
        viewModelScope.launch {
            val items = withContext(Dispatchers.IO) { media.trashed() }
            _state.update { it.copy(trash = items, trashSelection = it.trashSelection.intersect(items.map { m -> m.id }.toSet())) }
        }
    }

    fun toggle(f: Finding, id: Long) = _state.update { s ->
        val cur = s.selected(f)
        s.copy(selection = s.selection + (f to if (id in cur) cur - id else cur + id))
    }

    fun setSelection(f: Finding, ids: Set<Long>) = _state.update { it.copy(selection = it.selection + (f to ids)) }

    fun selectSuggested(f: Finding) = setSelection(f, if (f.grouped) _state.value.groups(f).flatMap { g -> g.extras.map { it.id } }.toSet() else _state.value.items(f).map { it.id }.toSet())

    fun toggleTrash(id: Long) = _state.update { s -> s.copy(trashSelection = if (id in s.trashSelection) s.trashSelection - id else s.trashSelection + id) }

    fun setTrashSelection(ids: Set<Long>) = _state.update { it.copy(trashSelection = ids) }

    fun consumeMessage() = _state.update { it.copy(message = null) }

    fun delete(f: Finding, confirmed: Boolean = false): DeleteStep? {
        val items = _state.value.selectedItems(f)
        if (items.isEmpty()) return null
        val trashable = if (Trash.supported) items.filter { it.kind != MediaKind.File } else emptyList()
        val direct = items - trashable.toSet()
        if (direct.isNotEmpty() && !confirmed) return DeleteStep.Confirm(direct.size, direct.sumOf { it.size }, Trash.supported, trashable.isNotEmpty())
        var freed = 0L
        if (direct.isNotEmpty()) {
            val gone = direct.filter { media.deleteFile(it) }
            removeItems(gone)
            freed = gone.sumOf { it.size }
            val failed = direct.size - gone.size
            _state.update { it.copy(message = "${formatBytes(freed)} liberados" + if (failed > 0) " · $failed não puderam ser apagados" else "") }
        }
        if (trashable.isNotEmpty()) {
            val sender = try { Trash.moveToTrash(context.contentResolver, trashable.map { media.mediaUri(it) }) } catch (e: Exception) { null }
            if (sender != null) {
                pending = Pending.Trash to trashable
                return DeleteStep.System(sender)
            }
            _state.update { it.copy(message = "Não foi possível mover para a lixeira") }
        }
        return DeleteStep.Done(freed, 0)
    }

    fun restoreTrash(): IntentSender? = trashRequest(Pending.Restore) { Trash.restore(context.contentResolver, it) }

    fun purgeTrash(all: Boolean): IntentSender? {
        if (all) _state.update { it.copy(trashSelection = it.trash.map { m -> m.id }.toSet()) }
        return trashRequest(Pending.Purge) { Trash.deleteForever(context.contentResolver, it) }
    }

    private fun trashRequest(kind: Pending, build: (List<android.net.Uri>) -> IntentSender?): IntentSender? {
        val s = _state.value
        val items = s.trash.filter { it.id in s.trashSelection }
        if (items.isEmpty()) return null
        pending = kind to items
        return build(items.map { it.uri })
    }

    fun onSystemResult(ok: Boolean) {
        val (kind, items) = pending ?: return
        pending = null
        if (!ok) return
        val size = items.sumOf { it.size }
        when (kind) {
            Pending.Trash -> {
                removeItems(items)
                _state.update { it.copy(message = "${formatBytes(size)} movidos para a lixeira. Esvazie a lixeira para liberar o espaço.") }
            }
            Pending.Restore -> {
                _state.update { it.copy(message = "${items.size} itens restaurados", trashSelection = emptySet()) }
                scan()
            }
            Pending.Purge -> _state.update { it.copy(message = "${formatBytes(size)} liberados", trashSelection = emptySet()) }
        }
        refreshStorage()
        loadTrash()
    }

    private fun removeItems(items: List<MediaItem>) {
        val ids = items.map { it.id }.toSet()
        _state.update { s ->
            fun prune(groups: List<PhotoGroup>) = groups.map { g ->
                val left = g.items.filter { it.id !in ids }
                PhotoGroup(left, if (left.any { it.id == g.keepId }) g.keepId else left.firstOrNull()?.id ?: g.keepId)
            }.filter { it.items.size >= 2 }
            s.copy(
                duplicates = prune(s.duplicates),
                similar = prune(s.similar),
                lists = s.lists.mapValues { (_, list) -> list.filter { it.id !in ids } },
                selection = s.selection.mapValues { (_, sel) -> sel - ids }
            )
        }
    }

    private fun refreshStorage() {
        viewModelScope.launch(Dispatchers.IO) {
            val (total, free) = Access.storage(context)
            _state.update { s -> s.copy(storage = s.storage?.copy(total = total, free = free)) }
        }
    }
}
