package app.faxina.mobile.model

import android.net.Uri
import androidx.compose.ui.graphics.ImageBitmap

enum class MediaKind { Image, Video, Audio, File }

data class MediaItem(
    val id: Long,
    val uri: Uri,
    val name: String,
    val size: Long,
    val dateTaken: Long,
    val dateModified: Long,
    val width: Int,
    val height: Int,
    val bucket: String,
    val path: String,
    val mime: String,
    val kind: MediaKind,
    val duration: Long = 0,
    val file: String = ""
)

data class PhotoGroup(val items: List<MediaItem>, val keepId: Long) {
    val extras: List<MediaItem> get() = items.filter { it.id != keepId }
    val extraSize: Long get() = extras.sumOf { it.size }
}

data class StorageSummary(
    val total: Long,
    val free: Long,
    val images: Long,
    val videos: Long,
    val audio: Long,
    val apps: Long?
) {
    val used: Long get() = total - free
    val other: Long get() = maxOf(0, used - images - videos - audio - (apps ?: 0))
}

data class AppEntry(
    val packageName: String,
    val label: String,
    val icon: ImageBitmap?,
    val appBytes: Long,
    val dataBytes: Long,
    val cacheBytes: Long,
    val lastUsed: Long,
    val installed: Long,
    val system: Boolean = false
) {
    val total: Long get() = appBytes + dataBytes
}

enum class Finding(val title: String, val subtitle: String, val grouped: Boolean = false) {
    Duplicates("Fotos duplicadas", "Cópias idênticas da mesma foto", true),
    Similar("Fotos parecidas", "Sequências e quase iguais", true),
    Blurry("Fotos borradas ou escuras", "Tremidas, desfocadas ou quase pretas"),
    Screenshots("Capturas de tela", "Prints que você já não precisa"),
    Received("Imagens recebidas", "WhatsApp, Telegram e outros apps"),
    LargeVideos("Vídeos grandes", "Acima de 50 MB"),
    LargeFiles("Arquivos grandes", "Acima de 100 MB, fora fotos e vídeos"),
    Apks("Instaladores APK", "Apps instalados não precisam mais do .apk"),
    OldDownloads("Downloads antigos", "Na pasta Download há mais de 90 dias")
}

enum class MediaAccess { None, Partial, Full }
