package app.faxina.mobile.analysis

import kotlin.math.abs
import kotlin.math.ln

data class PhotoFeature(
    val id: Long,
    val width: Int,
    val height: Int,
    val size: Long,
    val dateTaken: Long,
    val hash: Long,
    val blur: Double,
    val brightness: Double
)

object Grouping {
    fun score(f: PhotoFeature): Double = ln(f.blur + 1) + 1.5 * ln(f.size.toDouble() + 1)

    val quality: Comparator<PhotoFeature> = compareByDescending<PhotoFeature> { it.width.toLong() * it.height }
        .thenByDescending(::score)
        .thenBy { it.dateTaken }

    private fun ratio(f: PhotoFeature): Double {
        if (f.width <= 0 || f.height <= 0) return 1.0
        val r = f.width.toDouble() / f.height
        return if (r < 1) 1 / r else r
    }

    private fun informative(f: PhotoFeature): Boolean {
        val bits = java.lang.Long.bitCount(f.hash)
        return bits in 4..60 && f.blur >= 2.0
    }

    fun similar(features: List<PhotoFeature>, maxDistance: Int = 6, maxRatioDiff: Double = 0.12): List<List<PhotoFeature>> {
        val items = features.filter(::informative)
        val n = items.size
        val parent = IntArray(n) { it }
        fun find(i: Int): Int {
            var x = i
            while (parent[x] != x) {
                parent[x] = parent[parent[x]]
                x = parent[x]
            }
            return x
        }
        val hashes = LongArray(n) { items[it].hash }
        val ratios = DoubleArray(n) { ratio(items[it]) }
        for (i in 0 until n) {
            val hi = hashes[i]
            for (j in i + 1 until n) {
                if (java.lang.Long.bitCount(hi xor hashes[j]) > maxDistance) continue
                if (abs(ratios[i] - ratios[j]) > maxRatioDiff) continue
                val a = find(i)
                val b = find(j)
                if (a != b) parent[b] = a
            }
        }
        return items.indices.groupBy(::find).values
            .filter { it.size >= 2 }
            .map { group -> group.map { items[it] }.sortedWith(quality) }
            .sortedByDescending { group -> group.drop(1).sumOf { it.size } }
    }

    fun blurry(features: List<PhotoFeature>, blurLimit: Double = 30.0, darkLimit: Double = 22.0): List<PhotoFeature> =
        features.filter { it.width.toLong() * it.height >= 300L * 300 && (it.blur < blurLimit || it.brightness < darkLimit) }
            .sortedBy { it.blur }
}
