package app.faxina.mobile.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.util.Size
import app.faxina.mobile.analysis.ImageMath
import app.faxina.mobile.analysis.PhotoFeature
import app.faxina.mobile.model.MediaItem
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import java.util.concurrent.atomic.AtomicInteger

class PhotoAnalyzer(private val context: Context, private val cache: FeatureCache) {
    private val thumbSize = 256

    suspend fun analyze(items: List<MediaItem>, onProgress: (Int) -> Unit): List<PhotoFeature> = coroutineScope {
        cache.load()
        val done = AtomicInteger()
        val gate = Semaphore(4)
        val result = items.map { item ->
            async(Dispatchers.IO) {
                gate.withPermit {
                    val f = feature(item)
                    onProgress(done.incrementAndGet())
                    f
                }
            }
        }.awaitAll().filterNotNull()
        cache.save(items.map { it.id }.toSet())
        result
    }

    private fun feature(item: MediaItem): PhotoFeature? {
        val cached = cache.get(item.id, item.dateModified, item.size)
        if (cached != null) return PhotoFeature(item.id, item.width, item.height, item.size, item.dateTaken, cached.hash, cached.blur.toDouble(), cached.brightness.toDouble())
        val bmp = thumbnail(item) ?: return null
        return try {
            val w = bmp.width
            val h = bmp.height
            val px = IntArray(w * h)
            bmp.getPixels(px, 0, w, 0, 0, w, h)
            val gray = ImageMath.luminance(px)
            val hash = ImageMath.dHash(gray, w, h)
            val blur = ImageMath.blurScore(gray, w, h)
            val bright = ImageMath.brightness(gray)
            cache.put(item.id, FeatureCache.Entry(item.dateModified, item.size, hash, blur.toFloat(), bright.toFloat()))
            PhotoFeature(item.id, item.width, item.height, item.size, item.dateTaken, hash, blur, bright)
        } catch (e: Exception) {
            null
        } finally {
            bmp.recycle()
        }
    }

    private fun thumbnail(item: MediaItem): Bitmap? = try {
        val raw = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) context.contentResolver.loadThumbnail(item.uri, Size(thumbSize, thumbSize), null) else decodeSampled(item)
        if (raw != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && raw.config == Bitmap.Config.HARDWARE) raw.copy(Bitmap.Config.ARGB_8888, false).also { raw.recycle() } else raw
    } catch (e: Exception) {
        null
    }

    private fun decodeSampled(item: MediaItem): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(item.uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        val largest = maxOf(bounds.outWidth, bounds.outHeight)
        if (largest <= 0) return null
        var sample = 1
        while (largest / (sample * 2) >= thumbSize) sample *= 2
        val opts = BitmapFactory.Options().apply { inSampleSize = sample }
        val bmp = context.contentResolver.openInputStream(item.uri)?.use { BitmapFactory.decodeStream(it, null, opts) } ?: return null
        val scale = thumbSize.toFloat() / maxOf(bmp.width, bmp.height)
        if (scale >= 1f) return bmp
        val scaled = Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt().coerceAtLeast(1), (bmp.height * scale).toInt().coerceAtLeast(1), true)
        if (scaled != bmp) bmp.recycle()
        return scaled
    }
}
