package app.faxina.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.outlined.Android
import androidx.compose.material.icons.outlined.Circle
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.FolderZip
import androidx.compose.material.icons.outlined.Movie
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import app.faxina.mobile.UiState
import app.faxina.mobile.model.AppEntry
import app.faxina.mobile.model.Finding
import app.faxina.mobile.model.MediaItem
import app.faxina.mobile.model.MediaKind
import app.faxina.mobile.ui.components.ActionBar
import app.faxina.mobile.ui.components.EmptyState
import app.faxina.mobile.ui.components.FxCard
import app.faxina.mobile.ui.components.IconTile
import app.faxina.mobile.ui.components.Thumb
import app.faxina.mobile.ui.theme.Fx
import app.faxina.mobile.util.daysAgo
import app.faxina.mobile.util.formatBytes
import app.faxina.mobile.util.formatCount
import app.faxina.mobile.util.formatDate
import app.faxina.mobile.util.plural
import coil.compose.AsyncImage
import coil.request.ImageRequest

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DetailBar(title: String, subtitle: String?, onBack: () -> Unit, actions: @Composable () -> Unit = {}) {
    TopAppBar(
        title = {
            Column {
                Text(title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (subtitle != null) Text(subtitle, style = MaterialTheme.typography.bodySmall, color = Fx.muted, maxLines = 1)
            }
        },
        navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Voltar") } },
        actions = { actions() },
        windowInsets = androidx.compose.foundation.layout.WindowInsets(0, 0, 0, 0),
        colors = TopAppBarDefaults.topAppBarColors(containerColor = Fx.bg)
    )
}

@Composable
fun PreviewDialog(item: MediaItem, onDismiss: () -> Unit) {
    val context = LocalContext.current
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxWidth().padding(16.dp).clip(RoundedCornerShape(18.dp)).background(Fx.card)) {
            AsyncImage(
                model = ImageRequest.Builder(context).data(item.uri).size(1600).build(),
                contentDescription = item.name,
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxWidth().height(420.dp).background(Color.Black)
            )
            Column(Modifier.padding(16.dp)) {
                Text(item.name, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Spacer(Modifier.height(4.dp))
                val dims = if (item.width > 0) " · ${item.width}×${item.height}" else ""
                Text("${formatBytes(item.size)}$dims · ${formatDate(item.dateTaken)}", style = MaterialTheme.typography.bodySmall, color = Fx.muted)
                if (item.path.isNotEmpty()) Text(item.path, style = MaterialTheme.typography.bodySmall, color = Fx.dim)
                Spacer(Modifier.height(8.dp))
                TextButton(onClick = onDismiss, modifier = Modifier.align(Alignment.End)) { Text("Fechar") }
            }
        }
    }
}

@Composable
fun FindingScreen(
    f: Finding,
    state: UiState,
    padding: PaddingValues,
    onBack: () -> Unit,
    onToggle: (Long) -> Unit,
    onSelect: (Set<Long>) -> Unit,
    onSuggested: () -> Unit,
    onDelete: () -> Unit
) {
    var preview by remember { mutableStateOf<MediaItem?>(null) }
    val selected = state.selected(f)
    val items = state.items(f)
    val selectedSize = state.selectedItems(f).sumOf { it.size }
    Column(Modifier.fillMaxSize().padding(top = padding.calculateTopPadding())) {
        DetailBar(f.title, "${plural(state.count(f), "item", "itens")} · ${formatBytes(state.savings(f))}", onBack) {
            if (items.isNotEmpty()) {
                TextButton(onClick = { if (selected.isEmpty()) onSuggested() else onSelect(emptySet()) }) {
                    Text(if (selected.isEmpty()) (if (f.grouped) "Sugeridas" else "Tudo") else "Nenhuma")
                }
            }
        }
        Box(Modifier.weight(1f)) {
            when {
                state.scanning && items.isEmpty() -> EmptyState("Analisando…", "Isso leva alguns segundos na primeira vez.")
                items.isEmpty() -> EmptyState("Nada por aqui", "Não encontramos ${f.title.lowercase()}. Bom sinal!")
                f.grouped -> GroupList(f, state, selected, onToggle) { preview = it }
                items.first().kind == MediaKind.File || f == Finding.LargeFiles || f == Finding.OldDownloads || f == Finding.Apks -> FileList(items, selected, onToggle)
                else -> MediaGrid(f, items, selected, onToggle) { preview = it }
            }
        }
        if (items.isNotEmpty()) {
            val onlyFiles = state.selectedItems(f).let { sel -> sel.isNotEmpty() && sel.all { it.kind == MediaKind.File } }
            ActionBar(selected.size, selectedSize, if (onlyFiles) "Apagar" else "Mover para a lixeira", danger = onlyFiles, onClear = if (selected.isNotEmpty()) ({ onSelect(emptySet()) }) else null, onClick = onDelete)
        }
    }
    preview?.let { PreviewDialog(it) { preview = null } }
}

@Composable
private fun GroupList(f: Finding, state: UiState, selected: Set<Long>, onToggle: (Long) -> Unit, onPreview: (MediaItem) -> Unit) {
    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            Text(
                if (f == Finding.Duplicates) "Cada grupo tem cópias idênticas. A mais antiga (original) fica; as cópias já vêm marcadas."
                else "Fotos quase iguais. A marcada como MELHOR tem a maior resolução e nitidez. Toque para escolher o que apagar; segure para ver maior.",
                style = MaterialTheme.typography.bodySmall,
                color = Fx.muted
            )
        }
        items(state.groups(f), key = { it.keepId }) { g ->
            FxCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("${g.items.size} fotos", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                    Text("libera ${formatBytes(g.extraSize)}", style = MaterialTheme.typography.bodySmall, color = Fx.mint)
                }
                Spacer(Modifier.height(10.dp))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(g.items, key = { it.id }) { item ->
                        Box(Modifier.width(116.dp)) {
                            Thumb(item, item.id in selected, badge = if (item.id == g.keepId) (if (f == Finding.Duplicates) "ORIGINAL" else "MELHOR") else null, onClick = { onToggle(item.id) }, onLongClick = { onPreview(item) })
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MediaGrid(f: Finding, items: List<MediaItem>, selected: Set<Long>, onToggle: (Long) -> Unit, onPreview: (MediaItem) -> Unit) {
    LazyVerticalGrid(GridCells.Adaptive(108.dp), contentPadding = PaddingValues(12.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        item(span = { GridItemSpan(maxLineSpan) }) {
            Text(
                when (f) {
                    Finding.Blurry -> "Fotos com pouca nitidez ou muito escuras, das piores para as melhores. Segure para conferir antes."
                    Finding.Screenshots -> "Capturas de tela, das mais antigas para as mais novas."
                    Finding.Received -> "Imagens salvas por apps de mensagem, das maiores para as menores."
                    Finding.LargeVideos -> "Vídeos acima de 50 MB, dos maiores para os menores."
                    else -> f.subtitle
                },
                style = MaterialTheme.typography.bodySmall,
                color = Fx.muted,
                modifier = Modifier.padding(4.dp, 4.dp, 4.dp, 8.dp)
            )
        }
        items(items, key = { it.id }) { item -> Thumb(item, item.id in selected, onClick = { onToggle(item.id) }, onLongClick = { onPreview(item) }) }
    }
}

@Composable
private fun FileList(items: List<MediaItem>, selected: Set<Long>, onToggle: (Long) -> Unit) {
    LazyColumn(contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        items(items, key = { it.id }) { item ->
            val on = item.id in selected
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(if (on) Fx.mint.copy(alpha = 0.08f) else Color.Transparent).clickable { onToggle(item.id) }.padding(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(if (on) Icons.Filled.CheckCircle else Icons.Outlined.Circle, null, tint = if (on) Fx.mint else Fx.dim)
                Spacer(Modifier.width(10.dp))
                val name = item.name.lowercase()
                val (icon, tint) = when {
                    name.endsWith(".apk") -> Icons.Outlined.Android to Fx.mint
                    item.kind == MediaKind.Video -> Icons.Outlined.Movie to Fx.pink
                    name.endsWith(".zip") || name.endsWith(".rar") || name.endsWith(".7z") -> Icons.Outlined.FolderZip to Fx.violet
                    else -> Icons.Outlined.Description to Fx.blue
                }
                IconTile(icon, tint)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(item.name, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("${item.path.ifEmpty { item.bucket }} · ${formatDate(item.dateModified)}", style = MaterialTheme.typography.bodySmall, color = Fx.dim, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Spacer(Modifier.width(8.dp))
                Text(formatBytes(item.size), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
fun AppsScreen(state: UiState, padding: PaddingValues, onGrantUsage: () -> Unit, onLoad: () -> Unit, onUninstall: (String) -> Unit, onDetails: (String) -> Unit) {
    var filter by remember { mutableStateOf(0) }
    var bySize by remember { mutableStateOf(true) }
    val all = state.apps.orEmpty()
    val user = all.filter { !it.system }
    val system = all.filter { it.system }
    val apps = when (filter) {
        1 -> state.unusedApps
        2 -> system
        else -> user
    }.let { list -> if (bySize) list.sortedByDescending { it.total } else list.sortedBy { if (it.lastUsed == 0L) Long.MAX_VALUE else it.lastUsed } }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp, padding.calculateTopPadding() + 8.dp, 16.dp, padding.calculateBottomPadding() + 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            Column {
                Text("Apps", style = MaterialTheme.typography.headlineMedium)
                Text(if (state.apps == null) "Quanto cada app ocupa e quando foi usado" else "${user.size} apps instalados · ${formatBytes(user.sumOf { it.total })}", style = MaterialTheme.typography.bodyMedium, color = Fx.muted)
            }
        }
        if (!state.usageAccess) {
            item {
                FxCard(border = Fx.violet.copy(alpha = 0.4f)) {
                    Text("Permitir acesso de uso", style = MaterialTheme.typography.titleMedium)
                    Text("O Android só mostra o tamanho dos apps e quando cada um foi usado se você liberar o \"Acesso ao uso\" para o Faxina.", style = MaterialTheme.typography.bodySmall, color = Fx.muted)
                    Spacer(Modifier.height(12.dp))
                    Button(onClick = onGrantUsage) { Text("Abrir configuração") }
                }
            }
        }
        if (state.apps == null) {
            item {
                Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                    if (state.appsLoading) Text("Lendo apps…", color = Fx.muted) else OutlinedButton(onClick = onLoad) { Text("Analisar apps") }
                }
            }
        } else {
            item {
                Column {
                    androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        item { FilterChip(selected = filter == 0, onClick = { filter = 0 }, label = { Text("Instalados (${user.size})") }, colors = chipColors()) }
                        item { FilterChip(selected = filter == 1, onClick = { filter = 1 }, label = { Text("Sem uso há 30+ dias (${state.unusedApps.size})") }, colors = chipColors()) }
                        item { FilterChip(selected = filter == 2, onClick = { filter = 2 }, label = { Text("Sistema (${system.size})") }, colors = chipColors()) }
                    }
                    TextButton(onClick = { bySize = !bySize }) { Text(if (bySize) "Ordenar: maiores primeiro" else "Ordenar: menos usados primeiro") }
                }
            }
            if (apps.isEmpty()) item {
                EmptyState("Nenhum app aqui", when (filter) {
                    1 -> "Você usou todos os seus apps no último mês."
                    0 -> "Nenhum app instalado por você. Os que vieram com o celular estão em Sistema."
                    else -> "Nenhum app encontrado."
                })
            }
            items(apps, key = { it.packageName }) { app -> AppRow(app, state.usageAccess, onUninstall, onDetails) }
        }
    }
}

@Composable
private fun chipColors() = FilterChipDefaults.filterChipColors(selectedContainerColor = Fx.mintDark, selectedLabelColor = Fx.text, labelColor = Fx.muted)

@Composable
private fun AppRow(app: AppEntry, usage: Boolean, onUninstall: (String) -> Unit, onDetails: (String) -> Unit) {
    FxCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (app.icon != null) androidx.compose.foundation.Image(app.icon, null, Modifier.size(40.dp).clip(RoundedCornerShape(10.dp)))
            else Box(Modifier.size(40.dp).clip(RoundedCornerShape(10.dp)).background(Fx.card2))
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(app.label, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(if (usage) daysAgo(app.lastUsed) else app.packageName, style = MaterialTheme.typography.bodySmall, color = Fx.muted, maxLines = 1)
            }
            if (usage) {
                Column(horizontalAlignment = Alignment.End) {
                    Text(formatBytes(app.total), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                    if (app.cacheBytes > 0) Text("cache ${formatBytes(app.cacheBytes)}", style = MaterialTheme.typography.bodySmall, color = Fx.dim)
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { onDetails(app.packageName) }) { Text(if (app.system) "Detalhes" else "Limpar cache") }
            if (!app.system) Button(onClick = { onUninstall(app.packageName) }) { Text("Desinstalar") }
        }
    }
}

@Composable
fun TrashScreen(state: UiState, padding: PaddingValues, onBack: () -> Unit, onToggle: (Long) -> Unit, onSelect: (Set<Long>) -> Unit, onRestore: () -> Unit, onEmpty: () -> Unit) {
    var confirm by remember { mutableStateOf(false) }
    val selected = state.trashSelection
    Column(Modifier.fillMaxSize().padding(top = padding.calculateTopPadding())) {
        DetailBar("Lixeira", "${plural(state.trash.size, "item", "itens")} · ${formatBytes(state.trash.sumOf { it.size })}", onBack) {
            if (state.trash.isNotEmpty()) TextButton(onClick = { onSelect(if (selected.isEmpty()) state.trash.map { it.id }.toSet() else emptySet()) }) { Text(if (selected.isEmpty()) "Tudo" else "Nenhum") }
        }
        Box(Modifier.weight(1f)) {
            if (state.trash.isEmpty()) EmptyState("Lixeira vazia", "Fotos e vídeos que você apagar ficam aqui por 30 dias antes de sumirem de vez.")
            else LazyVerticalGrid(GridCells.Adaptive(108.dp), contentPadding = PaddingValues(12.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                items(state.trash, key = { it.id }) { item -> Thumb(item, item.id in selected, onClick = { onToggle(item.id) }) }
            }
        }
        if (state.trash.isNotEmpty()) {
            Row(Modifier.fillMaxWidth().background(Fx.card2).navigationBarsPadding().padding(horizontal = 16.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = onRestore, enabled = selected.isNotEmpty(), modifier = Modifier.weight(1f)) { Text("Restaurar") }
                Button(onClick = { confirm = true }, modifier = Modifier.weight(1f), colors = androidx.compose.material3.ButtonDefaults.buttonColors(containerColor = Fx.red, contentColor = Fx.bg)) {
                    Text(if (selected.isEmpty()) "Esvaziar lixeira" else "Apagar de vez")
                }
            }
        }
    }
    if (confirm) {
        AlertDialog(
            onDismissRequest = { confirm = false },
            title = { Text(if (selected.isEmpty()) "Esvaziar a lixeira?" else "Apagar ${selected.size} itens de vez?") },
            text = { Text("Isso libera o espaço, mas não pode ser desfeito.") },
            confirmButton = { TextButton(onClick = { confirm = false; onEmpty() }) { Text("Apagar", color = Fx.red) } },
            dismissButton = { TextButton(onClick = { confirm = false }) { Text("Cancelar") } },
            containerColor = Fx.card
        )
    }
}
