package com.bigsis.app.monitor

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.provider.ContactsContract
import androidx.core.content.ContextCompat

/**
 * Read-only view of the phone's contacts (needs READ_CONTACTS, asked during onboarding).
 * Used for the onboarding picker and to tell a saved contact from an unknown sender.
 * Nothing from here is stored or sent anywhere.
 */
object PhoneBook {
    data class Entry(val name: String, val phone: String)

    private const val CACHE_MS = 10 * 60 * 1000L
    @Volatile private var cachedAt = 0L
    @Volatile private var names: Set<String> = emptySet()
    @Volatile private var phones: Set<String> = emptySet()

    fun granted(ctx: Context) =
        ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED

    /** One entry per person (first phone number), sorted by name. */
    fun list(ctx: Context): List<Entry> {
        if (!granted(ctx)) return emptyList()
        val out = LinkedHashMap<String, Entry>()
        runCatching {
            ctx.contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                arrayOf(
                    ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                    ContactsContract.CommonDataKinds.Phone.NUMBER,
                ),
                null, null,
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " COLLATE LOCALIZED ASC",
            )?.use { c ->
                while (c.moveToNext()) {
                    val id = c.getString(0) ?: continue
                    val name = c.getString(1)?.trim().orEmpty()
                    val phone = c.getString(2)?.trim().orEmpty()
                    if (name.isNotEmpty() && id !in out) out[id] = Entry(name, phone)
                }
            }
        }
        return out.values.toList()
    }

    /** Is this notification sender someone saved in the phone (by name or number)? */
    fun contains(ctx: Context, sender: String): Boolean {
        if (!granted(ctx)) return false
        refresh(ctx)
        val phone = ContactMatcher.phoneKey(sender)
        if (phone.isNotEmpty() && phone in phones) return true
        val key = ContactMatcher.normalize(sender)
        return key.isNotEmpty() && key in names
    }

    @Synchronized
    private fun refresh(ctx: Context) {
        if (System.currentTimeMillis() - cachedAt < CACHE_MS) return
        val entries = list(ctx)
        names = entries.map { ContactMatcher.normalize(it.name) }.filter { it.isNotEmpty() }.toSet()
        phones = entries.map { ContactMatcher.phoneKey(it.phone) }.filter { it.isNotEmpty() }.toSet()
        cachedAt = System.currentTimeMillis()
    }

    fun clear() {
        cachedAt = 0L
        names = emptySet()
        phones = emptySet()
    }
}
