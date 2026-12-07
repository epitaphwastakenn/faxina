package app.faxina.mobile.analysis

object ImageMath {
    fun luminance(argb: IntArray): IntArray = IntArray(argb.size) { i ->
        val p = argb[i]
        ((p shr 16 and 0xFF) * 299 + (p shr 8 and 0xFF) * 587 + (p and 0xFF) * 114) / 1000
    }

    fun resize(gray: IntArray, w: Int, h: Int, tw: Int, th: Int): DoubleArray {
        val out = DoubleArray(tw * th)
        for (ty in 0 until th) {
            val y0 = ty * h / th
            val y1 = maxOf(y0 + 1, (ty + 1) * h / th)
            for (tx in 0 until tw) {
                val x0 = tx * w / tw
                val x1 = maxOf(x0 + 1, (tx + 1) * w / tw)
                var sum = 0L
                for (y in y0 until y1) for (x in x0 until x1) sum += gray[y * w + x]
                out[ty * tw + tx] = sum.toDouble() / ((y1 - y0) * (x1 - x0))
            }
        }
        return out
    }

    fun dHash(gray: IntArray, w: Int, h: Int): Long {
        val s = resize(gray, w, h, 9, 8)
        var hash = 0L
        var bit = 0
        for (y in 0 until 8) for (x in 0 until 8) {
            if (s[y * 9 + x] > s[y * 9 + x + 1]) hash = hash or (1L shl bit)
            bit++
        }
        return hash
    }

    fun blurScore(gray: IntArray, w: Int, h: Int): Double {
        if (w < 3 || h < 3) return 0.0
        var sum = 0.0
        var sq = 0.0
        var n = 0
        for (y in 1 until h - 1) for (x in 1 until w - 1) {
            val i = y * w + x
            val lap = (gray[i - w] + gray[i + w] + gray[i - 1] + gray[i + 1] - 4 * gray[i]).toDouble()
            sum += lap
            sq += lap * lap
            n++
        }
        val mean = sum / n
        return sq / n - mean * mean
    }

    fun brightness(gray: IntArray): Double = if (gray.isEmpty()) 0.0 else gray.average()

    fun hamming(a: Long, b: Long): Int = java.lang.Long.bitCount(a xor b)
}
