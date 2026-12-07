package app.faxina.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.FolderOpen
import androidx.compose.material.icons.outlined.Android
import androidx.compose.material.icons.outlined.Apps
import androidx.compose.material.icons.outlined.BlurOn
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Collections
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material.icons.outlined.Screenshot
import androidx.compose.material.icons.outlined.VideoLibrary
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import app.faxina.mobile.UiState
import app.faxina.mobile.data.Trash
import app.faxina.mobile.model.Finding
import app.faxina.mobile.model.MediaAccess
import app.faxina.mobile.ui.components.Chip
import app.faxina.mobile.ui.components.FxCard
import app.faxina.mobile.ui.components.IconTile
import app.faxina.mobile.ui.components.Legend
import app.faxina.mobile.ui.components.SectionLabel
import app.faxina.mobile.ui.components.SegmentBar
import app.faxina.mobile.ui.components.StorageRing
import app.faxina.mobile.ui.theme.Fx
import app.faxina.mobile.util.formatBytes
import app.faxina.mobile.util.formatCount

fun Finding.icon(): ImageVector = when (this) {
    Finding.Duplicates -> Icons.Outlined.ContentCopy
    Finding.Similar -> Icons.Outlined.Collections
    Finding.Blurry -> Icons.Outlined.BlurOn
    Finding.Screenshots -> Icons.Outlined.Screenshot
    Finding.Received -> Icons.Outlined.Forum
    Finding.LargeVideos -> Icons.Outlined.VideoLibrary
    Finding.LargeFiles -> Icons.Outlined.FolderOpen
    Finding.Apks -> Icons.Outlined.Android
    Finding.OldDownloads -> Icons.Outlined.Download
}

fun Finding.color(): Color = when (this) {
    Finding.Duplicates -> Fx.mint
    Finding.Similar -> Fx.violet
    Finding.Blurry -> Fx.amber
    Finding.Screenshots -> Fx.blue
    Finding.Received -> Fx.pink
    Finding.LargeVideos -> Fx.red
    Finding.LargeFiles -> Fx.blue
    Finding.Apks -> Fx.mint
    Finding.OldDownloads -> Fx.amber
}

val photoFindings = listOf(Finding.Duplicates, Finding.Similar, Finding.Blurry, Finding.Screenshots, Finding.Received)
val fileFindings = listOf(Finding.LargeVideos, Finding.LargeFiles, Finding.Apks, Finding.OldDownloads)

@Composable
fun FindingRow(state: UiState, f: Finding, onClick: () -> Unit) {
    val count = state.count(f)
    val ready = state.scannedAt > 0 || (state.lists.containsKey(f) && !f.grouped)
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable(onClick = onClick).padding(vertical = 10.dp, horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        IconTile(f.icon(), f.color())
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(f.title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
            Text(if (ready || count > 0) "${formatCount(count)} ${if (count == 1) "item" else "itens"} · ${f.subtitle}" else f.subtitle, style = MaterialTheme.typography.bodySmall, color = Fx.muted, maxLines = 1)
        }
        Spacer(Modifier.width(8.dp))
        Text(if (ready || count > 0) formatBytes(state.savings(f)) else "…", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
        Icon(Icons.Outlined.ChevronRight, null, tint = Fx.dim)
    }
}

@Composable
fun ScanCard(state: UiState, onScan: () -> Unit) {
    val p = state.progress
    FxCard {
        if (state.scanning && p != null) {
            Text(p.stage + "…", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
            Spacer(Modifier.height(10.dp))
            if (p.total > 0) {
                LinearProgressIndicator(progress = { p.done.toFloat() / p.total }, modifier = Modifier.fillMaxWidth(), color = Fx.mint, trackColor = Fx.line)
                Spacer(Modifier.height(6.dp))
                Text("${formatCount(p.done)} de ${formatCount(p.total)} fotos", style = MaterialTheme.typography.bodySmall, color = Fx.muted)
            } else {
                LinearProgressIndicator(modifier = Modifier.fillMaxWidth(), color = Fx.mint, trackColor = Fx.line)
            }
        } else {
            val total = state.totalSavings
            SectionLabel("Dá para liberar")
            Spacer(Modifier.height(6.dp))
            Row(verticalAlignment = Alignment.Bottom) {
                Text("até ${formatBytes(total)}", style = MaterialTheme.typography.headlineMedium, color = Fx.mint)
            }
            Text("Revise cada categoria antes de apagar. Tudo vai para a lixeira primeiro.", style = MaterialTheme.typography.bodySmall, color = Fx.muted)
            Spacer(Modifier.height(12.dp))
            OutlinedButton(onClick = onScan) { Text("Analisar de novo") }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun StorageCard(state: UiState) {
    val s = state.storage
    FxCard {
        if (s == null) {
            Text("Lendo o armazenamento…", color = Fx.muted)
            return@FxCard
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            StorageRing(s.used.toFloat() / s.total, Modifier.size(108.dp), color = if (s.free < s.total / 10) Fx.red else Fx.mint) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("${(s.used * 100 / s.total)}%", style = MaterialTheme.typography.titleLarge)
                    Text("usado", style = MaterialTheme.typography.bodySmall, color = Fx.muted)
                }
            }
            Spacer(Modifier.width(18.dp))
            Column {
                Text(formatBytes(s.free), style = MaterialTheme.typography.headlineMedium)
                Text("livres de ${formatBytes(s.total)}", style = MaterialTheme.typography.bodyMedium, color = Fx.muted)
            }
        }
        Spacer(Modifier.height(16.dp))
        val segments = listOfNotNull(
            s.images to Fx.blue,
            s.videos to Fx.pink,
            s.audio to Fx.amber,
            s.apps?.let { it to Fx.violet },
            s.other to Color(0xFF4A5263)
        )
        SegmentBar(segments, s.total)
        Spacer(Modifier.height(10.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Legend(Fx.blue, "Fotos", formatBytes(s.images))
            Legend(Fx.pink, "Vídeos", formatBytes(s.videos))
            Legend(Fx.amber, "Áudio", formatBytes(s.audio))
            if (s.apps != null) Legend(Fx.violet, "Apps", formatBytes(s.apps))
            Legend(Color(0xFF4A5263), if (s.apps == null) "Apps e sistema" else "Sistema e outros", formatBytes(s.other))
        }
    }
}

@Composable
fun PartialBanner(onGrant: () -> Unit) {
    FxCard(border = Fx.amber.copy(alpha = 0.4f)) {
        Text("Acesso só às fotos escolhidas", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
        Text("O Faxina só vê as fotos que você selecionou. Para achar todas as duplicadas, permita o acesso a todas.", style = MaterialTheme.typography.bodySmall, color = Fx.muted)
        Spacer(Modifier.height(10.dp))
        OutlinedButton(onClick = onGrant) { Text("Permitir todas as fotos") }
    }
}

@Composable
fun HomeScreen(state: UiState, padding: PaddingValues, onScan: () -> Unit, onOpen: (Finding) -> Unit, onApps: () -> Unit, onGrantMedia: () -> Unit) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp, padding.calculateTopPadding() + 8.dp, 16.dp, padding.calculateBottomPadding() + 16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Logo()
                Spacer(Modifier.width(10.dp))
                Text("Faxina", style = MaterialTheme.typography.titleLarge)
            }
        }
        item { StorageCard(state) }
        if (state.access == MediaAccess.Partial) item { PartialBanner(onGrantMedia) }
        item { ScanCard(state, onScan) }
        item {
            FxCard {
                SectionLabel("Fotos")
                Spacer(Modifier.height(4.dp))
                photoFindings.forEach { FindingRow(state, it) { onOpen(it) } }
            }
        }
        item {
            FxCard {
                SectionLabel("Arquivos")
                Spacer(Modifier.height(4.dp))
                fileFindings.forEach { FindingRow(state, it) { onOpen(it) } }
                if (!state.allFiles) Text("Arquivos grandes, APKs e downloads aparecem depois de liberar o acesso a arquivos na aba Arquivos.", style = MaterialTheme.typography.bodySmall, color = Fx.dim, modifier = Modifier.padding(top = 6.dp))
            }
        }
        item {
            FxCard {
                SectionLabel("Apps")
                Spacer(Modifier.height(4.dp))
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable(onClick = onApps).padding(vertical = 10.dp, horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    IconTile(Icons.Outlined.Apps, Fx.violet)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text("Apps que você não usa", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
                        val unused = state.unusedApps
                        Text(
                            when {
                                !state.usageAccess -> "Libere o acesso de uso para ver"
                                state.apps == null -> "Toque para analisar"
                                else -> "${unused.size} sem uso há 30+ dias"
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = Fx.muted
                        )
                    }
                    if (state.apps != null && state.usageAccess) Text(formatBytes(state.unusedApps.sumOf { it.total }), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                    Icon(Icons.Outlined.ChevronRight, null, tint = Fx.dim)
                }
            }
        }
    }
}

@Composable
fun Logo(size: Int = 28) {
    Box(
        Modifier.size(size.dp).clip(RoundedCornerShape((size * 0.3).dp)).background(androidx.compose.ui.graphics.Brush.linearGradient(listOf(Fx.violet, Color(0xFF2BB3A0), Fx.mint))),
        contentAlignment = Alignment.Center
    ) {
        Box(Modifier.size((size * 0.48).dp).clip(RoundedCornerShape((size * 0.12).dp)).background(Fx.bg))
    }
}

@Composable
fun HubScreen(title: String, subtitle: String, state: UiState, findings: List<Finding>, padding: PaddingValues, onOpen: (Finding) -> Unit, header: @Composable () -> Unit = {}, footer: @Composable () -> Unit = {}) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp, padding.calculateTopPadding() + 8.dp, 16.dp, padding.calculateBottomPadding() + 16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            Column {
                Text(title, style = MaterialTheme.typography.headlineMedium)
                Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = Fx.muted)
            }
        }
        item { header() }
        items(findings.size) { i ->
            val f = findings[i]
            FxCard(Modifier.clickable { onOpen(f) }) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconTile(f.icon(), f.color())
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(f.title, style = MaterialTheme.typography.titleMedium)
                        Text(f.subtitle, style = MaterialTheme.typography.bodySmall, color = Fx.muted)
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(formatBytes(state.savings(f)), style = MaterialTheme.typography.titleMedium, color = if (state.savings(f) > 0) Fx.text else Fx.dim)
                        Text("${formatCount(state.count(f))} ${if (state.count(f) == 1) "item" else "itens"}", style = MaterialTheme.typography.bodySmall, color = Fx.muted)
                    }
                }
                val preview = state.items(f).take(4)
                if (preview.isNotEmpty() && f != Finding.LargeFiles && f != Finding.Apks && f != Finding.OldDownloads) {
                    Spacer(Modifier.height(12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        preview.forEach { item ->
                            Box(Modifier.weight(1f)) { app.faxina.mobile.ui.components.Thumb(item, false, onClick = { onOpen(f) }) }
                        }
                        repeat(4 - preview.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
            }
        }
        item { footer() }
    }
}

@Composable
fun FilesFooter(state: UiState, onGrantFiles: () -> Unit, onTrash: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (!state.allFiles) {
            FxCard(border = Fx.blue.copy(alpha = 0.4f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconTile(Icons.Outlined.Lock, Fx.blue)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text("Ver todos os arquivos", style = MaterialTheme.typography.titleMedium)
                        Text("Para achar arquivos grandes, APKs e downloads antigos, o Android exige o acesso a todos os arquivos.", style = MaterialTheme.typography.bodySmall, color = Fx.muted)
                    }
                }
                Spacer(Modifier.height(12.dp))
                Button(onClick = onGrantFiles) { Text("Permitir acesso") }
            }
        }
        if (Trash.supported) {
            FxCard(Modifier.clickable(onClick = onTrash)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconTile(Icons.Outlined.DeleteOutline, Fx.red)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text("Lixeira", style = MaterialTheme.typography.titleMedium)
                        Text("Fotos e vídeos apagados ficam aqui por 30 dias", style = MaterialTheme.typography.bodySmall, color = Fx.muted)
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(formatBytes(state.trash.sumOf { it.size }), style = MaterialTheme.typography.titleMedium)
                        Text("${state.trash.size} itens", style = MaterialTheme.typography.bodySmall, color = Fx.muted)
                    }
                }
            }
        }
    }
}

@Composable
fun PermissionScreen(padding: PaddingValues, denied: Boolean, onGrant: () -> Unit, onSettings: () -> Unit) {
    Column(Modifier.fillMaxSize().padding(padding).padding(28.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        Logo(64)
        Spacer(Modifier.height(24.dp))
        Text("Faxina", style = MaterialTheme.typography.headlineMedium)
        Spacer(Modifier.height(8.dp))
        Text("Encontra fotos duplicadas, parecidas e borradas, vídeos enormes e apps esquecidos — e libera espaço com segurança.", style = MaterialTheme.typography.bodyLarge, color = Fx.muted, textAlign = TextAlign.Center)
        Spacer(Modifier.height(24.dp))
        FxCard {
            listOf(
                Icons.Outlined.PhotoLibrary to "Tudo é analisado no próprio celular. Nada é enviado para a internet.",
                Icons.Outlined.DeleteOutline to "Nada é apagado sem você confirmar, e as fotos vão para a lixeira primeiro."
            ).forEach { (icon, text) ->
                Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(icon, null, tint = Fx.mint)
                    Spacer(Modifier.width(12.dp))
                    Text(text, style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
        Spacer(Modifier.height(24.dp))
        Button(onClick = if (denied) onSettings else onGrant, modifier = Modifier.fillMaxWidth().height(50.dp)) {
            Text(if (denied) "Abrir configurações" else "Permitir acesso às fotos e vídeos", fontWeight = FontWeight.SemiBold)
        }
        if (denied) {
            Spacer(Modifier.height(8.dp))
            Text("O acesso foi negado. Libere \"Fotos e vídeos\" nas permissões do app.", style = MaterialTheme.typography.bodySmall, color = Fx.muted, textAlign = TextAlign.Center)
        }
    }
}

@Composable
fun BadgeRow(vararg chips: Pair<String, Color>) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { chips.forEach { (t, c) -> Chip(t, c) } }
}
