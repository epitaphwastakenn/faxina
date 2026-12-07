package app.faxina.mobile.ui

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Apps
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import app.faxina.mobile.DeleteStep
import app.faxina.mobile.MainViewModel
import app.faxina.mobile.data.Access
import app.faxina.mobile.model.Finding
import app.faxina.mobile.model.MediaAccess
import app.faxina.mobile.ui.screens.AppsScreen
import app.faxina.mobile.ui.screens.FilesFooter
import app.faxina.mobile.ui.screens.FindingScreen
import app.faxina.mobile.ui.screens.HomeScreen
import app.faxina.mobile.ui.screens.HubScreen
import app.faxina.mobile.ui.screens.PartialBanner
import app.faxina.mobile.ui.screens.PermissionScreen
import app.faxina.mobile.ui.screens.TrashScreen
import app.faxina.mobile.ui.screens.fileFindings
import app.faxina.mobile.ui.screens.photoFindings
import app.faxina.mobile.ui.theme.Fx
import app.faxina.mobile.util.formatBytes
import app.faxina.mobile.util.plural

private data class Tab(val route: String, val label: String, val icon: ImageVector)

private val tabs = listOf(
    Tab("home", "Início", Icons.Outlined.Home),
    Tab("photos", "Fotos", Icons.Outlined.PhotoLibrary),
    Tab("files", "Arquivos", Icons.Outlined.Folder),
    Tab("apps", "Apps", Icons.Outlined.Apps)
)

@Composable
fun FaxinaApp(vm: MainViewModel) {
    val state by vm.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val nav = rememberNavController()
    val snackbar = remember { SnackbarHostState() }
    var asked by rememberSaveable { mutableStateOf(false) }
    var confirm by remember { mutableStateOf<Pair<Finding, DeleteStep.Confirm>?>(null) }

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { vm.refreshAccess() }

    val permissions = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        asked = true
        vm.refreshAccess()
    }
    val system = rememberLauncherForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { vm.onSystemResult(it.resultCode == Activity.RESULT_OK) }

    LaunchedEffect(state.message) {
        val m = state.message ?: return@LaunchedEffect
        snackbar.showSnackbar(m)
        vm.consumeMessage()
    }

    val askMedia = { permissions.launch(Access.mediaPermissions()) }
    val openSettings = { context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))) }
    val launch = { intent: Intent -> runCatching { context.startActivity(intent) } }

    fun delete(f: Finding, confirmed: Boolean = false) {
        when (val step = vm.delete(f, confirmed)) {
            is DeleteStep.System -> system.launch(IntentSenderRequest.Builder(step.sender).build())
            is DeleteStep.Confirm -> confirm = f to step
            else -> Unit
        }
    }

    val backStack by nav.currentBackStackEntryAsState()
    val route = backStack?.destination?.route
    val showBar = state.access != MediaAccess.None && tabs.any { it.route == route }

    Scaffold(
        containerColor = Fx.bg,
        snackbarHost = { SnackbarHost(snackbar) { Snackbar(it, containerColor = Fx.card2, contentColor = Fx.text, actionColor = Fx.mint) } },
        bottomBar = { if (showBar) BottomBar(nav, route) }
    ) { padding ->
        if (state.access == MediaAccess.None) {
            PermissionScreen(padding, denied = asked, onGrant = askMedia, onSettings = openSettings)
            return@Scaffold
        }
        NavHost(nav, startDestination = "home", modifier = Modifier.fillMaxSize()) {
            composable("home") {
                HomeScreen(state, padding, onScan = vm::scan, onOpen = { nav.navigate("finding/${it.name}") }, onApps = { nav.navigate("apps") { launchSingleTop = true } }, onGrantMedia = askMedia)
            }
            composable("photos") {
                HubScreen("Fotos", "Duplicadas, parecidas, borradas e mais", state, photoFindings, padding, onOpen = { nav.navigate("finding/${it.name}") }, header = {
                    if (state.access == MediaAccess.Partial) PartialBanner(askMedia)
                })
            }
            composable("files") {
                HubScreen("Arquivos", "Vídeos e arquivos que mais ocupam espaço", state, fileFindings, padding, onOpen = { nav.navigate("finding/${it.name}") }, footer = {
                    FilesFooter(state, onGrantFiles = { launch(Access.allFilesIntent(context)) }, onTrash = { nav.navigate("trash") })
                })
            }
            composable("apps") {
                LaunchedEffect(Unit) { if (state.apps == null) vm.loadApps() }
                AppsScreen(
                    state,
                    padding,
                    onGrantUsage = { launch(Access.usageIntent()) },
                    onLoad = vm::loadApps,
                    onUninstall = { launch(Access.uninstallIntent(it)) },
                    onDetails = { launch(Access.appDetailsIntent(it)) }
                )
            }
            composable("finding/{name}") { entry ->
                val f = Finding.valueOf(entry.arguments?.getString("name") ?: Finding.Duplicates.name)
                FindingScreen(
                    f,
                    state,
                    PaddingValues(top = padding.calculateTopPadding()),
                    onBack = { nav.popBackStack() },
                    onToggle = { vm.toggle(f, it) },
                    onSelect = { vm.setSelection(f, it) },
                    onSuggested = { vm.selectSuggested(f) },
                    onDelete = { delete(f) }
                )
            }
            composable("trash") {
                LaunchedEffect(Unit) { vm.loadTrash() }
                TrashScreen(
                    state,
                    PaddingValues(top = padding.calculateTopPadding()),
                    onBack = { nav.popBackStack() },
                    onToggle = vm::toggleTrash,
                    onSelect = vm::setTrashSelection,
                    onRestore = { vm.restoreTrash()?.let { system.launch(IntentSenderRequest.Builder(it).build()) } },
                    onEmpty = { vm.purgeTrash(state.trashSelection.isEmpty())?.let { system.launch(IntentSenderRequest.Builder(it).build()) } }
                )
            }
        }
    }

    confirm?.let { (f, step) ->
        val what = plural(step.count, "arquivo", "arquivos")
        val verb = if (step.count == 1) "será apagado" else "serão apagados"
        AlertDialog(
            onDismissRequest = { confirm = null },
            title = { Text("Apagar $what de vez?") },
            text = {
                Text(
                    if (step.hasTrash) "A lixeira do Android só guarda fotos, vídeos e áudios, então ${formatBytes(step.size)} $verb definitivamente." + if (step.alsoMedia) " As fotos e vídeos selecionados vão para a lixeira." else ""
                    else "Nesta versão do Android não existe lixeira: ${formatBytes(step.size)} $verb definitivamente."
                )
            },
            confirmButton = { TextButton(onClick = { confirm = null; delete(f, true) }) { Text("Apagar", color = Fx.red) } },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text("Cancelar") } },
            containerColor = Fx.card
        )
    }
}

@Composable
private fun BottomBar(nav: NavHostController, route: String?) {
    NavigationBar(containerColor = Fx.card) {
        tabs.forEach { tab ->
            NavigationBarItem(
                selected = route == tab.route,
                onClick = {
                    nav.navigate(tab.route) {
                        popUpTo("home") { saveState = true }
                        launchSingleTop = true
                        restoreState = true
                    }
                },
                icon = { Icon(tab.icon, tab.label) },
                label = { Text(tab.label) },
                colors = NavigationBarItemDefaults.colors(selectedIconColor = Fx.onMint, indicatorColor = Fx.mint, selectedTextColor = Fx.text, unselectedIconColor = Fx.muted, unselectedTextColor = Fx.muted)
            )
        }
    }
}
