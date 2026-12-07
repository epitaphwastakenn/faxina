package app.faxina.mobile.util

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.min
import kotlin.math.pow

private val ptBr: Locale = Locale.forLanguageTag("pt-BR")
private val units = listOf("B", "KB", "MB", "GB", "TB")

fun formatBytes(bytes: Long): String {
    if (bytes <= 0) return "0 B"
    val i = min(4, floor(ln(bytes.toDouble()) / ln(1024.0)).toInt())
    val v = bytes / 1024.0.pow(i)
    val decimals = if (i == 0 || v >= 100) 0 else if (v >= 10) 1 else 2
    return String.format(ptBr, "%.${decimals}f %s", v, units[i])
}

fun formatCount(n: Int): String = String.format(ptBr, "%,d", n)

fun plural(n: Int, one: String, many: String): String = if (n == 1) "1 $one" else "${formatCount(n)} $many"

fun formatDate(millis: Long): String = if (millis <= 0) "—" else SimpleDateFormat("dd MMM yyyy", ptBr).format(Date(millis))

fun formatDuration(millis: Long): String {
    val s = millis / 1000
    return if (s >= 3600) String.format(ptBr, "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) else String.format(ptBr, "%d:%02d", s / 60, s % 60)
}

fun daysAgo(millis: Long, now: Long = System.currentTimeMillis()): String {
    if (millis <= 0) return "Sem registro de uso"
    val d = (now - millis) / 86_400_000L
    return when {
        d < 1 -> "Usado hoje"
        d == 1L -> "Usado ontem"
        d < 60 -> "Usado há $d dias"
        else -> "Usado há ${d / 30} meses"
    }
}
