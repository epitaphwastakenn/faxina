package app.faxina.mobile.data

import android.app.AppOpsManager
import android.app.usage.StorageStatsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.os.Build
import android.os.Process
import androidx.compose.ui.graphics.asImageBitmap
import androidx.core.graphics.drawable.toBitmap
import app.faxina.mobile.model.AppEntry
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class AppsRepository(private val context: Context) {
    fun hasUsageAccess(): Boolean {
        val ops = context.getSystemService(AppOpsManager::class.java) ?: return false
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
        } else {
            @Suppress("DEPRECATION")
            ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
        }
        return mode == AppOpsManager.MODE_ALLOWED
    }

    suspend fun load(): List<AppEntry> = withContext(Dispatchers.IO) {
        val pm = context.packageManager
        val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val launchable = pm.queryIntentActivities(launcher, 0).map { it.activityInfo.packageName }.toSet()
        val access = hasUsageAccess()
        val now = System.currentTimeMillis()
        val usage = if (access) {
            try {
                context.getSystemService(UsageStatsManager::class.java)?.queryAndAggregateUsageStats(now - 365L * 86_400_000L, now).orEmpty()
            } catch (e: Exception) {
                emptyMap()
            }
        } else emptyMap()
        val stats = context.getSystemService(StorageStatsManager::class.java)
        val user = Process.myUserHandle()
        @Suppress("DEPRECATION")
        pm.getInstalledApplications(0)
            .filter { it.packageName in launchable && it.packageName != context.packageName }
            .map { info ->
                val s = if (access) try { stats?.queryStatsForPackage(info.storageUuid, info.packageName, user) } catch (e: Exception) { null } else null
                val icon = try { pm.getApplicationIcon(info).toBitmap(96, 96).asImageBitmap() } catch (e: Exception) { null }
                val installed = try { pm.getPackageInfo(info.packageName, 0).firstInstallTime } catch (e: Exception) { 0L }
                AppEntry(
                    packageName = info.packageName,
                    label = pm.getApplicationLabel(info).toString(),
                    icon = icon,
                    appBytes = s?.appBytes ?: 0,
                    dataBytes = s?.dataBytes ?: 0,
                    cacheBytes = s?.cacheBytes ?: 0,
                    lastUsed = usage[info.packageName]?.lastTimeUsed ?: 0,
                    installed = installed,
                    system = isCoreSystem(info)
                )
            }
            .sortedByDescending { it.total }
    }

    private fun isCoreSystem(info: ApplicationInfo): Boolean =
        info.flags and ApplicationInfo.FLAG_SYSTEM != 0 && info.flags and ApplicationInfo.FLAG_UPDATED_SYSTEM_APP == 0
}
