package app.faxina.mobile.data

import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream

class FeatureCache(dir: File) {
    data class Entry(val modified: Long, val size: Long, val hash: Long, val blur: Float, val brightness: Float)

    private val file = File(dir, "features-v1.bin")
    private val entries = HashMap<Long, Entry>()
    private var loaded = false

    @Synchronized
    fun load() {
        if (loaded) return
        loaded = true
        if (!file.exists()) return
        try {
            DataInputStream(BufferedInputStream(FileInputStream(file))).use { input ->
                val count = input.readInt()
                repeat(count) {
                    val id = input.readLong()
                    entries[id] = Entry(input.readLong(), input.readLong(), input.readLong(), input.readFloat(), input.readFloat())
                }
            }
        } catch (e: Exception) {
            entries.clear()
        }
    }

    @Synchronized
    fun get(id: Long, modified: Long, size: Long): Entry? = entries[id]?.takeIf { it.modified == modified && it.size == size }

    @Synchronized
    fun put(id: Long, entry: Entry) {
        entries[id] = entry
    }

    @Synchronized
    fun save(keep: Set<Long>) {
        entries.keys.retainAll(keep)
        try {
            val tmp = File(file.parentFile, file.name + ".tmp")
            DataOutputStream(BufferedOutputStream(FileOutputStream(tmp))).use { out ->
                out.writeInt(entries.size)
                for ((id, e) in entries) {
                    out.writeLong(id)
                    out.writeLong(e.modified)
                    out.writeLong(e.size)
                    out.writeLong(e.hash)
                    out.writeFloat(e.blur)
                    out.writeFloat(e.brightness)
                }
            }
            tmp.renameTo(file)
        } catch (e: Exception) {
            file.delete()
        }
    }
}
