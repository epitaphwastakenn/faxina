package app.faxina.mobile.data

import android.Manifest
import android.app.usage.StorageStatsManager
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.os.storage.StorageManager
import android.provider.MediaStore
import android.provider.Settings
import androidx.core.content.ContextCompat
import app.faxina.mobile.model.MediaAccess

object Access {
    fun mediaPermissions(): Array<String> = when {
        Build.VERSION.SDK_INT >= 34 -> arrayOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO, Manifest.permission.READ_MEDIA_AUDIO, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED)
        Build.VERSION.SDK_INT >= 33 -> arrayOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO, Manifest.permission.READ_MEDIA_AUDIO)
        Build.VERSION.SDK_INT >= 29 -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        else -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE)
    }

    private fun granted(context: Context, permission: String) = ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    fun media(context: Context): MediaAccess = when {
        Build.VERSION.SDK_INT >= 33 && granted(context, Manifest.permission.READ_MEDIA_IMAGES) -> MediaAccess.Full
        Build.VERSION.SDK_INT >= 34 && granted(context, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) -> MediaAccess.Partial
        Build.VERSION.SDK_INT < 33 && granted(context, Manifest.permission.READ_EXTERNAL_STORAGE) -> MediaAccess.Full
        else -> MediaAccess.None
    }

    fun allFiles(context: Context): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) Environment.isExternalStorageManager() else granted(context, Manifest.permission.READ_EXTERNAL_STORAGE)

    fun allFilesIntent(context: Context): Intent =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:${context.packageName}"))
        else appDetailsIntent(context.packageName)

    fun usageIntent(): Intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)

    fun appDetailsIntent(packageName: String): Intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))

    fun uninstallIntent(packageName: String): Intent = Intent(Intent.ACTION_DELETE, Uri.parse("package:$packageName"))

    fun storage(context: Context): Pair<Long, Long> = try {
        val stats = context.getSystemService(StorageStatsManager::class.java)
        stats.getTotalBytes(StorageManager.UUID_DEFAULT) to stats.getFreeBytes(StorageManager.UUID_DEFAULT)
    } catch (e: Exception) {
        val fs = StatFs(Environment.getDataDirectory().path)
        fs.totalBytes to fs.availableBytes
    }
}

object Trash {
    val supported: Boolean get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R

    fun moveToTrash(resolver: ContentResolver, uris: List<Uri>): IntentSender? =
        if (supported) MediaStore.createTrashRequest(resolver, uris, true).intentSender else null

    fun restore(resolver: ContentResolver, uris: List<Uri>): IntentSender? =
        if (supported) MediaStore.createTrashRequest(resolver, uris, false).intentSender else null

    fun deleteForever(resolver: ContentResolver, uris: List<Uri>): IntentSender? =
        if (supported) MediaStore.createDeleteRequest(resolver, uris).intentSender else null

    fun deleteNow(resolver: ContentResolver, uris: List<Uri>): Set<Uri> =
        uris.filter { uri -> try { resolver.delete(uri, null, null) > 0 } catch (e: Exception) { false } }.toSet()
}
