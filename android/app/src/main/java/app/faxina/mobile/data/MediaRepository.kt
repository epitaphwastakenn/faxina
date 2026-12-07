package app.faxina.mobile.data

import android.content.ContentResolver
import android.content.ContentUris
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import app.faxina.mobile.model.MediaItem
import app.faxina.mobile.model.MediaKind
import java.security.MessageDigest

class MediaRepository(private val context: Context) {
    private val resolver: ContentResolver get() = context.contentResolver

    private fun collection(kind: MediaKind): Uri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        when (kind) {
            MediaKind.Image -> MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
            MediaKind.Video -> MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
            MediaKind.Audio -> MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
            MediaKind.File -> MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL)
        }
    } else {
        when (kind) {
            MediaKind.Image -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
            MediaKind.Video -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
            MediaKind.Audio -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
            MediaKind.File -> MediaStore.Files.getContentUri("external")
        }
    }

    private fun projection(kind: MediaKind): Array<String> {
        val cols = mutableListOf(
            MediaStore.MediaColumns._ID,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.DATE_MODIFIED,
            MediaStore.MediaColumns.MIME_TYPE
        )
        if (kind == MediaKind.Image || kind == MediaKind.Video) cols += listOf("width", "height", "datetaken", "bucket_display_name")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) cols += MediaStore.MediaColumns.RELATIVE_PATH
        cols += "_data"
        if (kind == MediaKind.Video || kind == MediaKind.Audio) cols += "duration"
        if (kind == MediaKind.File) cols += MediaStore.Files.FileColumns.MEDIA_TYPE
        return cols.toTypedArray()
    }

    fun query(kind: MediaKind, selection: String? = null, args: Array<String>? = null, sort: String? = null, trashed: Boolean = false, typeOf: (String) -> MediaKind = { kind }): List<MediaItem> {
        val uri = collection(kind)
        val extras = Bundle().apply {
            if (selection != null) putString(ContentResolver.QUERY_ARG_SQL_SELECTION, selection)
            if (args != null) putStringArray(ContentResolver.QUERY_ARG_SQL_SELECTION_ARGS, args)
            putString(ContentResolver.QUERY_ARG_SQL_SORT_ORDER, sort ?: "${MediaStore.MediaColumns.DATE_MODIFIED} DESC")
            if (trashed && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) putInt(MediaStore.QUERY_ARG_MATCH_TRASHED, MediaStore.MATCH_ONLY)
        }
        val out = ArrayList<MediaItem>()
        val cursor = try { resolver.query(uri, projection(kind), extras, null) } catch (e: Exception) { null } ?: return out
        cursor.use { c ->
            val id = c.getColumnIndex(MediaStore.MediaColumns._ID)
            val name = c.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME)
            val size = c.getColumnIndex(MediaStore.MediaColumns.SIZE)
            val modified = c.getColumnIndex(MediaStore.MediaColumns.DATE_MODIFIED)
            val mime = c.getColumnIndex(MediaStore.MediaColumns.MIME_TYPE)
            val width = c.getColumnIndex("width")
            val height = c.getColumnIndex("height")
            val taken = c.getColumnIndex("datetaken")
            val bucket = c.getColumnIndex("bucket_display_name")
            val path = c.getColumnIndex(if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) MediaStore.MediaColumns.RELATIVE_PATH else "_data")
            val duration = c.getColumnIndex("duration")
            val data = c.getColumnIndex("_data")
            while (c.moveToNext()) {
                val itemId = c.getLong(id)
                val mimeType = if (mime >= 0) c.getString(mime).orEmpty() else ""
                val dateModified = if (modified >= 0) c.getLong(modified) * 1000 else 0
                val dateTaken = if (taken >= 0 && !c.isNull(taken)) c.getLong(taken) else 0
                out += MediaItem(
                    id = itemId,
                    uri = ContentUris.withAppendedId(uri, itemId),
                    name = if (name >= 0) c.getString(name).orEmpty() else "",
                    size = if (size >= 0) c.getLong(size) else 0,
                    dateTaken = if (dateTaken > 0) dateTaken else dateModified,
                    dateModified = dateModified,
                    width = if (width >= 0) c.getInt(width) else 0,
                    height = if (height >= 0) c.getInt(height) else 0,
                    bucket = if (bucket >= 0) c.getString(bucket).orEmpty() else "",
                    path = if (path >= 0) c.getString(path).orEmpty() else "",
                    mime = mimeType,
                    kind = typeOf(mimeType),
                    duration = if (duration >= 0) c.getLong(duration) else 0,
                    file = if (data >= 0) c.getString(data).orEmpty() else ""
                )
            }
        }
        return out
    }

    fun mediaUri(item: MediaItem): Uri = if (item.kind == MediaKind.File) item.uri else ContentUris.withAppendedId(collection(item.kind), item.id)

    fun deleteFile(item: MediaItem): Boolean {
        val f = java.io.File(item.file)
        if (item.file.isNotEmpty() && f.isFile && f.delete()) {
            try { resolver.delete(item.uri, null, null) } catch (e: Exception) { android.media.MediaScannerConnection.scanFile(context, arrayOf(item.file), null, null) }
            return true
        }
        return try { resolver.delete(item.uri, null, null) > 0 } catch (e: Exception) { false }
    }

    fun images(): List<MediaItem> = query(MediaKind.Image)

    fun videos(): List<MediaItem> = query(MediaKind.Video, sort = "${MediaStore.MediaColumns.SIZE} DESC")

    fun audioBytes(): Long = query(MediaKind.Audio).sumOf { it.size }

    private fun kindOfMime(mime: String): MediaKind = when {
        mime.startsWith("image/") -> MediaKind.Image
        mime.startsWith("video/") -> MediaKind.Video
        mime.startsWith("audio/") -> MediaKind.Audio
        else -> MediaKind.File
    }

    fun largeFiles(minBytes: Long): List<MediaItem> = query(
        MediaKind.File,
        "${MediaStore.MediaColumns.SIZE} >= ? AND ${MediaStore.Files.FileColumns.MEDIA_TYPE} NOT IN (1, 3)",
        arrayOf(minBytes.toString()),
        "${MediaStore.MediaColumns.SIZE} DESC",
        typeOf = ::kindOfMime
    )

    fun apks(): List<MediaItem> = query(
        MediaKind.File,
        "${MediaStore.MediaColumns.DISPLAY_NAME} LIKE ?",
        arrayOf("%.apk"),
        "${MediaStore.MediaColumns.SIZE} DESC",
        typeOf = { MediaKind.File }
    )

    fun oldDownloads(olderThanMillis: Long): List<MediaItem> {
        val pathColumn = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) MediaStore.MediaColumns.RELATIVE_PATH else "_data"
        val pattern = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) "Download/%" else "%/Download/%"
        return query(
            MediaKind.File,
            "$pathColumn LIKE ? AND ${MediaStore.MediaColumns.DATE_MODIFIED} < ? AND ${MediaStore.MediaColumns.SIZE} > 0",
            arrayOf(pattern, (olderThanMillis / 1000).toString()),
            "${MediaStore.MediaColumns.SIZE} DESC",
            typeOf = ::kindOfMime
        )
    }

    fun trashed(): List<MediaItem> {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return emptyList()
        return (query(MediaKind.Image, trashed = true) + query(MediaKind.Video, trashed = true)).sortedByDescending { it.dateModified }
    }

    fun md5(uri: Uri): String? = try {
        resolver.openInputStream(uri)?.use { input ->
            val digest = MessageDigest.getInstance("MD5")
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val n = input.read(buffer)
                if (n < 0) break
                digest.update(buffer, 0, n)
            }
            digest.digest().joinToString("") { "%02x".format(it) }
        }
    } catch (e: Exception) {
        null
    }
}
