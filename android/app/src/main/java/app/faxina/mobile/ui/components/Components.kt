package app.faxina.mobile.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.PlayCircle
import androidx.compose.material.icons.outlined.Circle
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.faxina.mobile.model.MediaItem
import app.faxina.mobile.model.MediaKind
import app.faxina.mobile.ui.theme.Fx
import app.faxina.mobile.util.formatBytes
import app.faxina.mobile.util.formatDuration
import coil.compose.AsyncImage
import coil.request.ImageRequest

@Composable
fun FxCard(modifier: Modifier = Modifier, border: Color = Fx.line, content: @Composable ColumnScope.() -> Unit) {
    Surface(modifier = modifier.fillMaxWidth(), color = Fx.card, shape = RoundedCornerShape(16.dp), border = BorderStroke(1.dp, border)) {
        Column(Modifier.padding(16.dp), content = content)
    }
}

@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(text.uppercase(), style = MaterialTheme.typography.labelSmall, color = Fx.muted, modifier = modifier)
}

@Composable
fun Chip(text: String, color: Color) {
    Text(
        text,
        style = MaterialTheme.typography.labelSmall,
        color = color,
        modifier = Modifier.clip(RoundedCornerShape(6.dp)).background(color.copy(alpha = 0.12f)).border(1.dp, color.copy(alpha = 0.35f), RoundedCornerShape(6.dp)).padding(horizontal = 7.dp, vertical = 2.dp)
    )
}

@Composable
fun IconTile(icon: ImageVector, tint: Color, modifier: Modifier = Modifier) {
    Box(modifier.size(40.dp).clip(RoundedCornerShape(11.dp)).background(tint.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(22.dp))
    }
}

@Composable
fun StorageRing(fraction: Float, modifier: Modifier = Modifier, color: Color = Fx.mint, content: @Composable () -> Unit = {}) {
    Box(modifier, contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val stroke = size.minDimension * 0.09f
            val inset = stroke / 2
            val arcSize = Size(size.width - stroke, size.height - stroke)
            drawArc(Fx.line, -90f, 360f, false, Offset(inset, inset), arcSize, style = Stroke(stroke))
            drawArc(color, -90f, 360f * fraction.coerceIn(0f, 1f), false, Offset(inset, inset), arcSize, style = Stroke(stroke, cap = StrokeCap.Round))
        }
        content()
    }
}

@Composable
fun SegmentBar(segments: List<Pair<Long, Color>>, total: Long, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth().height(12.dp).clip(RoundedCornerShape(6.dp)).background(Fx.line)) {
        for ((value, color) in segments) {
            val w = if (total > 0) value.toFloat() / total else 0f
            if (w > 0.002f) Box(Modifier.fillMaxHeight().weight(w).background(color))
        }
        val rest = if (total > 0) 1f - segments.sumOf { it.first }.toFloat() / total else 1f
        if (rest > 0.002f) Spacer(Modifier.weight(rest))
    }
}

@Composable
fun Legend(color: Color, label: String, value: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(8.dp).clip(RoundedCornerShape(3.dp)).background(color))
        Spacer(Modifier.width(6.dp))
        Text(label, style = MaterialTheme.typography.bodySmall, color = Fx.muted)
        Spacer(Modifier.width(4.dp))
        Text(value, style = MaterialTheme.typography.bodySmall, color = Fx.text, fontWeight = FontWeight.SemiBold)
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun Thumb(item: MediaItem, selected: Boolean, modifier: Modifier = Modifier, badge: String? = null, onClick: () -> Unit, onLongClick: () -> Unit = {}) {
    val context = LocalContext.current
    Box(
        modifier.aspectRatio(1f).clip(RoundedCornerShape(10.dp)).background(Fx.card2)
            .border(if (selected) 2.dp else 0.dp, if (selected) Fx.mint else Color.Transparent, RoundedCornerShape(10.dp))
            .combinedClickable(onClick = onClick, onLongClick = onLongClick)
    ) {
        AsyncImage(
            model = ImageRequest.Builder(context).data(item.uri).size(320).crossfade(true).build(),
            contentDescription = item.name,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize()
        )
        if (selected) Box(Modifier.fillMaxSize().background(Fx.mint.copy(alpha = 0.18f)))
        Icon(
            if (selected) Icons.Filled.CheckCircle else Icons.Outlined.Circle,
            null,
            tint = if (selected) Fx.mint else Color.White.copy(alpha = 0.85f),
            modifier = Modifier.align(Alignment.TopEnd).padding(6.dp).size(22.dp).clip(CircleShape).background(if (selected) Fx.bg else Color.Black.copy(alpha = 0.25f))
        )
        if (badge != null) {
            Text(
                badge,
                style = MaterialTheme.typography.labelSmall,
                color = Fx.onMint,
                modifier = Modifier.align(Alignment.TopStart).padding(6.dp).clip(RoundedCornerShape(5.dp)).background(Fx.mint).padding(horizontal = 6.dp, vertical = 2.dp)
            )
        }
        if (item.kind == MediaKind.Video) {
            Icon(Icons.Filled.PlayCircle, null, tint = Color.White, modifier = Modifier.align(Alignment.Center).size(30.dp))
        }
        Text(
            if (item.kind == MediaKind.Video && item.duration > 0) "${formatDuration(item.duration)} · ${formatBytes(item.size)}" else formatBytes(item.size),
            style = MaterialTheme.typography.bodySmall,
            color = Color.White,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.align(Alignment.BottomStart).fillMaxWidth().background(Color.Black.copy(alpha = 0.45f)).padding(horizontal = 6.dp, vertical = 3.dp)
        )
    }
}

@Composable
fun ActionBar(count: Int, size: Long, label: String, danger: Boolean = false, onClear: (() -> Unit)? = null, onClick: () -> Unit) {
    Surface(color = Fx.card2, border = BorderStroke(1.dp, Fx.line2), shape = RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp)) {
        Row(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(app.faxina.mobile.util.plural(count, "selecionado", "selecionados"), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                Text(formatBytes(size), style = MaterialTheme.typography.bodySmall, color = Fx.mint)
            }
            if (onClear != null) {
                androidx.compose.material3.TextButton(onClick = onClear) { Text("Limpar", color = Fx.muted) }
            }
            Button(
                onClick = onClick,
                enabled = count > 0,
                colors = if (danger) ButtonDefaults.buttonColors(containerColor = Fx.red, contentColor = Fx.bg) else ButtonDefaults.buttonColors()
            ) { Text(label, fontWeight = FontWeight.SemiBold) }
        }
    }
}

@Composable
fun EmptyState(title: String, body: String, modifier: Modifier = Modifier, action: (@Composable () -> Unit)? = null) {
    Column(modifier.fillMaxWidth().padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, style = MaterialTheme.typography.titleMedium)
        Text(body, style = MaterialTheme.typography.bodyMedium, color = Fx.muted, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        if (action != null) {
            Spacer(Modifier.height(8.dp))
            action()
        }
    }
}
