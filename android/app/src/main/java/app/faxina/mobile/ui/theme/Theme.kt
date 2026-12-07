package app.faxina.mobile.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object Fx {
    val bg = Color(0xFF0C0E13)
    val bg2 = Color(0xFF12151C)
    val card = Color(0xFF161A22)
    val card2 = Color(0xFF1B2029)
    val line = Color(0xFF252B36)
    val line2 = Color(0xFF303746)
    val text = Color(0xFFE7E9EE)
    val muted = Color(0xFF8B93A3)
    val dim = Color(0xFF5D6576)
    val mint = Color(0xFF3DDC97)
    val mintDark = Color(0xFF1F7A55)
    val onMint = Color(0xFF062317)
    val violet = Color(0xFF9B8CFF)
    val amber = Color(0xFFF5B14C)
    val red = Color(0xFFFF6B6B)
    val blue = Color(0xFF5AA9FF)
    val pink = Color(0xFFF472B6)
}

private val scheme = darkColorScheme(
    primary = Fx.mint,
    onPrimary = Fx.onMint,
    primaryContainer = Fx.mintDark,
    onPrimaryContainer = Fx.text,
    secondary = Fx.violet,
    onSecondary = Fx.bg,
    background = Fx.bg,
    onBackground = Fx.text,
    surface = Fx.bg,
    onSurface = Fx.text,
    surfaceVariant = Fx.card2,
    onSurfaceVariant = Fx.muted,
    surfaceContainer = Fx.card,
    surfaceContainerHigh = Fx.card2,
    surfaceContainerHighest = Fx.card2,
    surfaceContainerLow = Fx.card,
    outline = Fx.line2,
    outlineVariant = Fx.line,
    error = Fx.red,
    secondaryContainer = Fx.card2,
    onSecondaryContainer = Fx.text
)

private val type = Typography(
    headlineMedium = TextStyle(fontSize = 26.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.3).sp),
    titleLarge = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.SemiBold),
    titleMedium = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 15.sp),
    bodyMedium = TextStyle(fontSize = 14.sp),
    bodySmall = TextStyle(fontSize = 12.sp),
    labelSmall = TextStyle(fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.8.sp)
)

@Composable
fun FaxinaTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = scheme, typography = type, content = content)
}
