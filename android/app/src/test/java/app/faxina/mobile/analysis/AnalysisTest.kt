package app.faxina.mobile.analysis

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

class AnalysisTest {
    private val w = 256
    private val h = 192

    private fun scene(seed: Int, shift: Int = 0, gain: Double = 1.0): IntArray {
        val r = Random(seed)
        val shapes = List(18) { Triple(r.nextInt(w), r.nextInt(h), 10 + r.nextInt(50)) to r.nextInt(256) }
        val base = r.nextInt(80)
        return IntArray(w * h) { i ->
            val x = i % w
            val y = i / w
            var v = base + x * 100 / w
            for ((idx, s) in shapes.withIndex()) {
                val (cx, cy, rad) = s.first
                val dx = x - cx - if (idx == 0) shift else 0
                val dy = y - cy
                if (dx * dx + dy * dy < rad * rad) v = s.second
            }
            (v * gain).toInt().coerceIn(0, 255)
        }
    }

    private fun blur(src: IntArray, k: Int): IntArray = IntArray(src.size) { i ->
        val x = i % w
        val y = i / w
        var sum = 0
        var n = 0
        for (dy in -k..k) for (dx in -k..k) {
            val xx = x + dx
            val yy = y + dy
            if (xx in 0 until w && yy in 0 until h) {
                sum += src[yy * w + xx]
                n++
            }
        }
        sum / n
    }

    private fun feature(id: Long, gray: IntArray, size: Long = 100_000) =
        PhotoFeature(id, 1600, 1200, size, id, ImageMath.dHash(gray, w, h), ImageMath.blurScore(gray, w, h), ImageMath.brightness(gray))

    @Test
    fun luminanceWeightsChannels() {
        val px = ImageMath.luminance(intArrayOf(0xFFFF0000.toInt(), 0xFF00FF00.toInt(), 0xFF0000FF.toInt(), 0xFFFFFFFF.toInt()))
        assertEquals(listOf(76, 149, 29, 255), px.toList())
    }

    @Test
    fun hashIsStableUnderSmallChanges() {
        val a = ImageMath.dHash(scene(1), w, h)
        val brighter = ImageMath.dHash(scene(1, gain = 1.08), w, h)
        val shifted = ImageMath.dHash(scene(1, shift = 4), w, h)
        assertTrue(ImageMath.hamming(a, brighter) <= 6)
        assertTrue(ImageMath.hamming(a, shifted) <= 6)
    }

    @Test
    fun hashSeparatesDifferentScenes() {
        val hashes = (1..8).map { ImageMath.dHash(scene(it * 31), w, h) }
        for (i in hashes.indices) for (j in i + 1 until hashes.size) assertTrue("cenas $i e $j", ImageMath.hamming(hashes[i], hashes[j]) > 10)
    }

    @Test
    fun blurLowersSharpness() {
        val sharp = scene(5)
        assertTrue(ImageMath.blurScore(blur(sharp, 4), w, h) < ImageMath.blurScore(sharp, w, h) / 4)
    }

    @Test
    fun similarGroupsBurstsAndKeepsOthersApart() {
        val features = listOf(
            feature(1, scene(10)),
            feature(2, scene(10, shift = 3)),
            feature(3, scene(10, shift = 6)),
            feature(4, scene(20)),
            feature(5, scene(30))
        )
        val groups = Grouping.similar(features)
        assertEquals(1, groups.size)
        assertEquals(setOf(1L, 2L, 3L), groups.first().map { it.id }.toSet())
    }

    @Test
    fun bestOfGroupPrefersResolutionThenQuality() {
        val gray = scene(40)
        val small = feature(1, gray).copy(width = 1200, height = 900, size = 300_000)
        val compressed = feature(2, gray).copy(size = 57_000, blur = 900.0)
        val original = feature(3, gray).copy(size = 91_000, blur = 780.0)
        val ranked = listOf(small, compressed, original).sortedWith(Grouping.quality).map { it.id }
        assertEquals(listOf(3L, 2L, 1L), ranked)
    }

    @Test
    fun blurryPicksSoftAndDarkPhotos() {
        val sharp = feature(1, scene(50))
        val soft = feature(2, blur(scene(51), 6))
        val dark = feature(3, scene(52, gain = 0.05))
        val found = Grouping.blurry(listOf(sharp, soft, dark)).map { it.id }.toSet()
        assertEquals(setOf(2L, 3L), found)
    }

    @Test
    fun uniformImagesAreNotGroupedAsSimilar() {
        val black = IntArray(w * h)
        val groups = Grouping.similar(listOf(feature(1, black), feature(2, black.copyOf()), feature(3, IntArray(w * h) { 3 })))
        assertTrue(groups.isEmpty())
    }
}
