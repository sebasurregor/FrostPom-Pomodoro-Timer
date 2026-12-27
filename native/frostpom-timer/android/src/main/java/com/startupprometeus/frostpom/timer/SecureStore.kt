package com.startupprometeus.frostpom.timer

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * FrostPom (v6.0.0) — un cajón cifrado para la sesión de tu cuenta (js/board.js, openVault).
 *
 * El texto se cifra con AES-GCM y se guarda en SharedPreferences privadas. La clave la crea y la guarda
 * el Keystore de Android: nunca sale de ahí, ni siquiera la app la puede leer. Si el archivo se copia a
 * otro teléfono (o vuelve de una copia de seguridad), sin esa clave no sirve.
 */
object SecureStore {
    private const val PREFS = "frostpom_secure"
    private const val ALIAS = "frostpom_session"
    private const val KEYSTORE = "AndroidKeyStore"
    private const val CIPHER = "AES/GCM/NoPadding"
    private const val TAG_BITS = 128
    private const val MAX_CHARS = 16_000
    private val NAME = Regex("^[a-z0-9_]{1,40}$")
    private val lock = Any()

    fun validName(name: String?): Boolean = name != null && NAME.matches(name)

    private fun prefs(ctx: Context): SharedPreferences = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun existingKey(): SecretKey? {
        val ks = KeyStore.getInstance(KEYSTORE)
        ks.load(null)
        return ks.getKey(ALIAS, null) as? SecretKey
    }

    private fun newKey(): SecretKey {
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
        gen.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return gen.generateKey()
    }

    /** Guarda el texto cifrado. Lanza la excepción si el teléfono no pudo (la app se entera y no pierde la sesión). */
    fun set(ctx: Context, name: String, value: String) {
        require(validName(name) && value.length <= MAX_CHARS) { "dato no válido" }
        synchronized(lock) {
            val cipher = Cipher.getInstance(CIPHER)
            cipher.init(Cipher.ENCRYPT_MODE, existingKey() ?: newKey())
            val body = cipher.doFinal(value.toByteArray(Charsets.UTF_8))
            val packed = Base64.encodeToString(cipher.iv, Base64.NO_WRAP) + "." + Base64.encodeToString(body, Base64.NO_WRAP)
            // commit (y no apply): al responder "listo", ya está escrito en el teléfono
            check(prefs(ctx).edit().putString(name, packed).commit()) { "no se pudo escribir" }
        }
    }

    /** El texto, o null si no hay nada o si ya no se puede abrir (otra clave: por ejemplo, un teléfono nuevo). */
    fun get(ctx: Context, name: String): String? {
        require(validName(name)) { "dato no válido" }
        synchronized(lock) {
            val packed = prefs(ctx).getString(name, null) ?: return null
            val key = existingKey() ?: return null
            val parts = packed.split(".")
            if (parts.size != 2) return null
            return try {
                val cipher = Cipher.getInstance(CIPHER)
                cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, Base64.decode(parts[0], Base64.NO_WRAP)))
                String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), Charsets.UTF_8)
            } catch (e: javax.crypto.AEADBadTagException) {
                null
            } catch (e: IllegalArgumentException) {
                null
            }
        }
    }

    fun remove(ctx: Context, name: String) {
        require(validName(name)) { "dato no válido" }
        synchronized(lock) { check(prefs(ctx).edit().remove(name).commit()) { "no se pudo borrar" } }
    }
}
