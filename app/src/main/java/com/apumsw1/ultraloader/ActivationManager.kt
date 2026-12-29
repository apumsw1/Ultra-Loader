package com.apumsw1.ultraloader

import android.app.Activity
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.animation.AccelerateDecelerateInterpolator
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import java.util.concurrent.Executors
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import android.animation.ObjectAnimator

object ActivationManager {

    private const val API_URL =
        "https://ultra-loader.ultraloader.workers.dev/api/activate"

    internal const val WHATSAPP_GROUP_URL =
        "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2"

    private const val PUBLIC_CONFIG_URL =
        "https://ultra-loader.ultraloader.workers.dev/api/public/config"

    private const val PREFS = "ultra_loader_activation_v1"
    private const val PREF_LICENSE = "encrypted_license"
    private const val PREF_LICENSES = "encrypted_licenses_v2"
    private const val PREF_DEVICE_ID = "stable_device_id"
    private const val PREF_PENDING_PURCHASED_KEY = "pending_purchased_key"
    private const val PREF_WHATSAPP_GROUP_URL = "cached_whatsapp_group_url"
    private const val KEY_ALIAS = "UltraLoaderActivationKeyV1"

    internal const val STATUS_ACTIVE = "ACTIVE"
    internal const val STATUS_EXPIRED = "EXPIRED"
    internal const val STATUS_REVOKED = "REVOKED"
    internal const val STATUS_INVALID = "INVALID"

    private const val CONNECT_TIMEOUT = 12000
    private const val READ_TIMEOUT = 15000

    private const val BG = 0xFF0B1220.toInt()
    private const val PANEL = 0xFF142238.toInt()
    private const val BLUE = 0xFF168DFF.toInt()
    private const val CYAN = 0xFF38D6FF.toInt()
    private const val WHITE = 0xFFFFFFFF.toInt()
    private const val MUTED = 0xFF9FB2CC.toInt()
    private const val GREEN = 0xFF21D49A.toInt()

    private val executor = Executors.newSingleThreadExecutor()

    internal data class License(
        val key: String,
        val deviceId: String,
        val expiresAt: Long,
        val status: String = STATUS_ACTIVE,
        val activatedAt: Long = 0L,
        val durationDays: Int = 0,
        val paidAmount: Int = 0
    )

    internal interface CipherDelegate {
        fun encrypt(plain: ByteArray): ByteArray
        fun decrypt(payload: ByteArray): ByteArray
    }

    private val keyStoreCipher = object : CipherDelegate {
        override fun encrypt(plain: ByteArray): ByteArray = aesGcmEncrypt(plain)
        override fun decrypt(payload: ByteArray): ByteArray = aesGcmDecrypt(payload)
    }

    @Volatile
    internal var cipherDelegate: CipherDelegate = keyStoreCipher

    @Volatile
    private var lastStatus = "NOT ACTIVATED"

    @Volatile
    private var lastServerValidationResult = "UNCHECKED"

    @Volatile
    private var lastDeviceValidationStatus: String? = null

    @Volatile
    private var currentActivationDialog: AlertDialog? = null

    @Volatile
    private var activeDialogRefreshCallback: ((String) -> Unit)? = null

    internal data class LicenseTerminalTelemetry(
        val maskedKey: String,
        val localStatus: String,
        val expirySummary: String,
        val deviceIdShort: String,
        val deviceValidation: String,
        val lastServerStatus: String
    )

    internal fun resetCipherForProduction() {
        cipherDelegate = keyStoreCipher
    }

    private fun dp(context: Context, value: Int): Int {
        return (value * context.resources.displayMetrics.density).toInt()
    }

    private fun rounded(
        color: Int,
        radius: Int,
        strokeColor: Int = Color.TRANSPARENT,
        strokeWidth: Int = 0
    ): GradientDrawable {
        return GradientDrawable().apply {
            setColor(color)
            cornerRadius = radius.toFloat()
            if (strokeWidth > 0) {
                setStroke(strokeWidth, strokeColor)
            }
        }
    }

    private fun gradient(
        start: Int,
        end: Int,
        radius: Int
    ): GradientDrawable {
        return GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            intArrayOf(start, end)
        ).apply {
            cornerRadius = radius.toFloat()
        }
    }

    private fun text(
        context: Context,
        value: String,
        size: Float,
        color: Int,
        bold: Boolean = false,
        gravity: Int = Gravity.START
    ): TextView {
        return TextView(context).apply {
            text = value
            textSize = size
            setTextColor(color)
            this.gravity = gravity
            if (bold) {
                typeface = Typeface.DEFAULT_BOLD
            }
        }
    }

    private fun addSpace(
        layout: LinearLayout,
        context: Context,
        height: Int
    ) {
        layout.addView(
            View(context),
            LinearLayout.LayoutParams(
                1,
                dp(context, height)
            )
        )
    }

    private fun makeButton(
        context: Context,
        label: String,
        buttonBackground: android.graphics.drawable.Drawable,
        color: Int
    ): TextView {
        return TextView(context).apply {
            text = label
            textSize = 14f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(color)
            gravity = Gravity.CENTER
            setBackground(buttonBackground)
            setPadding(
                dp(context, 12),
                dp(context, 15),
                dp(context, 12),
                dp(context, 15)
            )
            isClickable = true
            isFocusable = true
        }
    }

    private fun animatePress(view: View) {
        view.animate()
            .scaleX(0.96f)
            .scaleY(0.96f)
            .setDuration(90)
            .withEndAction {
                view.animate()
                    .scaleX(1f)
                    .scaleY(1f)
                    .setDuration(120)
                    .start()
            }
            .start()
    }

    private fun isEffectiveActive(license: License, nowMs: Long = System.currentTimeMillis()): Boolean {
        return license.status == STATUS_ACTIVE && license.expiresAt > nowMs
    }

    internal fun syncLocalExpiries(context: Context, nowMs: Long = System.currentTimeMillis()): List<License> {
        val current = readLicenses(context)
        var changed = false
        val updated = current.map { lic ->
            if (lic.status == STATUS_ACTIVE && lic.expiresAt <= nowMs) {
                changed = true
                lic.copy(status = STATUS_EXPIRED)
            } else {
                lic
            }
        }
        if (changed) {
            writeLicenses(context, updated)
        }
        return updated
    }

    internal fun getLicensesSnapshot(context: Context): List<License> {
        return syncLocalExpiries(context)
    }

    fun hasAccess(context: Context): Boolean {
        val nowMs = System.currentTimeMillis()
        val licenses = syncLocalExpiries(context, nowMs)
        return licenses.any { isEffectiveActive(it, nowMs) }
    }

    fun statusText(context: Context): String {
        val nowMs = System.currentTimeMillis()
        val licenses = syncLocalExpiries(context, nowMs)

        if (licenses.isEmpty()) {
            lastStatus = "NOT ACTIVATED"
            return "LICENSE: NOT ACTIVATED"
        }

        val active = licenses.filter { isEffectiveActive(it, nowMs) }
        if (active.isEmpty()) {
            val latestNonActive = licenses.last()
            lastStatus = latestNonActive.status
            return "LICENSE: ${latestNonActive.status}"
        }

        lastStatus = "ACTIVE"
        val permanent = active.any { it.expiresAt == Long.MAX_VALUE }
        val countTag = if (active.size > 1) " (${active.size} KEYS)" else ""
        if (permanent) {
            return "LICENSE: ACTIVE$countTag (PERMANENT)"
        }

        val primary = active.maxByOrNull { it.expiresAt } ?: active.first()
        val formatted = SimpleDateFormat(
            "dd MMM yyyy, hh:mm a",
            Locale.getDefault()
        ).format(Date(primary.expiresAt))

        return "LICENSE: ACTIVE$countTag\nEXPIRES: $formatted"
    }

    fun detailedStatusText(context: Context): String {
        val nowMs = System.currentTimeMillis()
        val licenses = syncLocalExpiries(context, nowMs)
        if (licenses.isEmpty()) {
            return "LICENSE: NOT ACTIVATED"
        }

        val formatter = SimpleDateFormat("dd MMM yyyy, hh:mm a", Locale.getDefault())
        return licenses.mapIndexed { index, lic ->
            val effectiveStatus = if (lic.status == STATUS_ACTIVE && lic.expiresAt <= nowMs) {
                STATUS_EXPIRED
            } else {
                lic.status
            }
            val masked = maskKey(lic.key)
            val expiryLabel = when {
                lic.expiresAt == Long.MAX_VALUE -> "PERMANENT"
                lic.expiresAt > 0L -> formatter.format(Date(lic.expiresAt))
                else -> "-"
            }
            val daysLabel = if (lic.durationDays > 0) " • ${lic.durationDays}d" else ""
            "#${index + 1} $masked [$effectiveStatus$daysLabel]\nEXP: $expiryLabel"
        }.joinToString("\n\n")
    }

    private fun maskKey(key: String): String {
        val clean = key.trim()
        if (clean.length <= 10) return clean
        return clean.take(6) + "••••" + clean.takeLast(4)
    }

    internal fun getTerminalTelemetry(context: Context): LicenseTerminalTelemetry {
        val nowMs = System.currentTimeMillis()
        val licenses = syncLocalExpiries(context, nowMs)
        val currentDeviceId = getDeviceId(context)
        val shortDevId = if (currentDeviceId.length > 8) {
            ".." + currentDeviceId.takeLast(6).uppercase(Locale.US)
        } else {
            currentDeviceId.uppercase(Locale.US)
        }

        if (licenses.isEmpty()) {
            return LicenseTerminalTelemetry(
                maskedKey = "NONE",
                localStatus = "NOT ACTIVATED",
                expirySummary = "NONE",
                deviceIdShort = shortDevId,
                deviceValidation = "UNBOUND",
                lastServerStatus = lastServerValidationResult
            )
        }

        val active = licenses.filter { isEffectiveActive(it, nowMs) }
        val primary = active.maxByOrNull { it.expiresAt } ?: licenses.last()
        val effectiveStatus = if (isEffectiveActive(primary, nowMs)) {
            STATUS_ACTIVE
        } else {
            primary.status
        }

        val expirySummary = when {
            effectiveStatus != STATUS_ACTIVE -> effectiveStatus
            primary.expiresAt == Long.MAX_VALUE -> "PERMANENT"
            primary.expiresAt > nowMs -> {
                val remMs = primary.expiresAt - nowMs
                val days = remMs / 86_400_000L
                val hours = (remMs % 86_400_000L) / 3_600_000L
                val mins = (remMs % 3_600_000L) / 60_000L
                when {
                    days > 0L -> "${days}d ${hours}h LEFT"
                    hours > 0L -> "${hours}h ${mins}m LEFT"
                    else -> "${mins.coerceAtLeast(1L)}m LEFT"
                }
            }
            else -> STATUS_EXPIRED
        }

        val deviceMatches = primary.deviceId == currentDeviceId
        val devValidation = lastDeviceValidationStatus ?: when {
            effectiveStatus == STATUS_ACTIVE && deviceMatches -> "BOUND ($shortDevId)"
            !deviceMatches -> "MISMATCH ($shortDevId)"
            else -> "$effectiveStatus ($shortDevId)"
        }

        return LicenseTerminalTelemetry(
            maskedKey = maskKey(primary.key),
            localStatus = effectiveStatus,
            expirySummary = expirySummary,
            deviceIdShort = shortDevId,
            deviceValidation = devValidation,
            lastServerStatus = lastServerValidationResult
        )
    }

    fun requireActivation(
        activity: Activity,
        onActivated: () -> Unit
    ) {
        if (hasAccess(activity)) {
            onActivated()
            return
        }

        if (isActivationDialogShowing()) {
            syncPendingPurchasedKeyToOpenDialog(activity)
            return
        }

        showActivationDialog(activity, cancelable = false, prefilledKey = null, onActivated = onActivated)
    }

    fun showAddKeyDialog(
        activity: Activity,
        prefilledKey: String? = null,
        onActivated: () -> Unit
    ) {
        if (isActivationDialogShowing()) {
            val k = prefilledKey?.trim().takeIf { !it.isNullOrBlank() }
                ?: peekPendingPurchasedKey(activity)
            if (!k.isNullOrBlank()) {
                activeDialogRefreshCallback?.invoke(k)
            }
            return
        }
        showActivationDialog(activity, cancelable = true, prefilledKey = prefilledKey, onActivated = onActivated)
    }

    internal fun isActivationDialogShowing(): Boolean {
        return currentActivationDialog?.isShowing == true
    }

    private fun showActivationDialog(
        activity: Activity,
        cancelable: Boolean,
        prefilledKey: String? = null,
        onActivated: () -> Unit
    ) {
        if (activity.isFinishing ||
            (Build.VERSION.SDK_INT >= 17 && activity.isDestroyed)
        ) return

        val root = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(
                dp(activity, 22),
                dp(activity, 22),
                dp(activity, 22),
                dp(activity, 18)
            )
            background = rounded(
                BG,
                dp(activity, 22)
            )
        }

        val scroll = ScrollView(activity).apply {
            isFillViewport = true
            clipToPadding = false
            addView(root)
        }

        val logo = TextView(activity).apply {
            text = "UL"
            textSize = 34f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(WHITE)
            gravity = Gravity.CENTER
            background = gradient(
                0xFF087BEA.toInt(),
                0xFF22C8F0.toInt(),
                dp(activity, 25)
            )
            elevation = dp(activity, 8).toFloat()
        }

        val logoContainer = LinearLayout(activity).apply {
            gravity = Gravity.CENTER
            addView(
                logo,
                LinearLayout.LayoutParams(
                    dp(activity, 82),
                    dp(activity, 82)
                )
            )
        }

        root.addView(
            logoContainer,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(activity, 92)
            )
        )

        val pulse = ObjectAnimator.ofFloat(
            logo,
            "alpha",
            0.72f,
            1f
        ).apply {
            duration = 1200
            repeatCount = ObjectAnimator.INFINITE
            repeatMode = ObjectAnimator.REVERSE
            interpolator = AccelerateDecelerateInterpolator()
        }
        pulse.start()

        addSpace(root, activity, 12)

        root.addView(
            text(
                activity,
                "ULTRA LOADER",
                23f,
                WHITE,
                true,
                Gravity.CENTER
            )
        )

        addSpace(root, activity, 5)

        root.addView(
            text(
                activity,
                "PREMIUM ACTIVATION CENTER",
                11f,
                CYAN,
                true,
                Gravity.CENTER
            )
        )

        addSpace(root, activity, 12)

        root.addView(
            text(
                activity,
                "Unlock your experience with a valid license.",
                13f,
                MUTED,
                false,
                Gravity.CENTER
            )
        )

        addSpace(root, activity, 22)

        val panel = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(
                dp(activity, 16),
                dp(activity, 18),
                dp(activity, 16),
                dp(activity, 18)
            )
            background = rounded(
                PANEL,
                dp(activity, 16),
                0xFF263F5E.toInt(),
                dp(activity, 1)
            )
        }

        root.addView(
            panel,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )

        panel.addView(
            text(
                activity,
                "ENTER ACTIVATION KEY",
                13f,
                WHITE,
                true
            )
        )

        addSpace(panel, activity, 10)

        val purchasedNoticeBox = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setPadding(
                dp(activity, 12),
                dp(activity, 10),
                dp(activity, 12),
                dp(activity, 10)
            )
            background = rounded(
                0xFF0A2422.toInt(),
                dp(activity, 10),
                GREEN,
                dp(activity, 1)
            )
        }
        val copyInstructionText = text(
            activity,
            "Please First Copy Your Key",
            13f,
            GREEN,
            true
        )
        val copyKeyButton = makeButton(
            activity,
            "Copy Key",
            rounded(
                0xFF0E3A4A.toInt(),
                dp(activity, 9),
                CYAN,
                dp(activity, 1)
            ),
            CYAN
        ).apply {
            setPadding(dp(activity, 10), dp(activity, 10), dp(activity, 10), dp(activity, 10))
        }
        purchasedNoticeBox.addView(copyInstructionText)
        addSpace(purchasedNoticeBox, activity, 8)
        purchasedNoticeBox.addView(
            copyKeyButton,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )
        panel.addView(
            purchasedNoticeBox,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                setMargins(0, 0, 0, dp(activity, 10))
            }
        )

        val keyInput = EditText(activity).apply {
            hint = "Enter your activation key"
            setHintTextColor(0xFF7287A4.toInt())
            setTextColor(WHITE)
            textSize = 15f
            setSingleLine(true)
            setPadding(
                dp(activity, 14),
                dp(activity, 13),
                dp(activity, 14),
                dp(activity, 13)
            )
            background = rounded(
                0xFF0B1729.toInt(),
                dp(activity, 11),
                0xFF385778.toInt(),
                dp(activity, 1)
            )
            setSelectAllOnFocus(false)
        }

        val applyPurchasedKeyToUi: (String) -> Unit = { newKey ->
            val clean = newKey.trim()
            if (clean.isNotBlank()) {
                keyInput.setText(clean)
                keyInput.setSelection(clean.length)
                purchasedNoticeBox.visibility = View.VISIBLE
            }
        }

        val initialKey = prefilledKey?.trim().takeIf { !it.isNullOrBlank() }
            ?: peekPendingPurchasedKey(activity)
        if (!initialKey.isNullOrBlank()) {
            applyPurchasedKeyToUi(initialKey)
        }

        copyKeyButton.setOnClickListener {
            animatePress(copyKeyButton)
            val toCopy = keyInput.text.toString().trim()
            if (toCopy.isNotBlank()) {
                copyToClipboard(activity, toCopy)
                Toast.makeText(activity, "Activation key copied", Toast.LENGTH_SHORT).show()
            }
        }

        panel.addView(
            keyInput,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(activity, 52)
            )
        )

        addSpace(panel, activity, 16)

        val activateButton = makeButton(
            activity,
            "ACTIVATE NOW",
            gradient(
                0xFF087BEA.toInt(),
                0xFF20B9F0.toInt(),
                dp(activity, 12)
            ),
            WHITE
        )

        panel.addView(
            activateButton,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(activity, 52)
            )
        )

        addSpace(root, activity, 12)

        val buyButton = makeButton(
            activity,
            "BUY ACTIVATION KEY",
            rounded(
                0xFF142D4A.toInt(),
                dp(activity, 12),
                0xFF299FE9.toInt(),
                dp(activity, 1)
            ),
            0xFF75D5FF.toInt()
        )

        root.addView(
            buyButton,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(activity, 50)
            )
        )

        addSpace(root, activity, 9)

        val whatsappButton = makeButton(
            activity,
            "JOIN WHATSAPP GROUP",
            rounded(
                0xFF128C7E.toInt(),
                dp(activity, 12),
                0xFF25D366.toInt(),
                dp(activity, 1)
            ),
            WHITE
        ).apply {
            contentDescription = "Join WhatsApp Group"
            setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.ic_whatsapp, 0, 0, 0)
            compoundDrawablePadding = dp(activity, 8)
            minHeight = dp(activity, 48)
            minimumHeight = dp(activity, 48)
        }

        root.addView(
            whatsappButton,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(activity, 48)
            )
        )
        syncPublicSupportConfigAsync(activity)

        var closeButtonRef: TextView? = null
        if (cancelable) {
            addSpace(root, activity, 9)

            val closeButton = makeButton(
                activity,
                "CLOSE",
                rounded(
                    0xFF142134.toInt(),
                    dp(activity, 12),
                    0xFF334E73.toInt(),
                    dp(activity, 1)
                ),
                MUTED
            )
            closeButtonRef = closeButton

            root.addView(
                closeButton,
                LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    dp(activity, 46)
                )
            )
        }

        addSpace(root, activity, 16)

        root.addView(
            text(
                activity,
                "SECURE LICENSE VERIFICATION",
                10f,
                MUTED,
                true,
                Gravity.CENTER
            )
        )

        addSpace(root, activity, 5)

        root.addView(
            text(
                activity,
                "ULTRA LOADER • LICENSE PROTECTED",
                9f,
                0xFF71839D.toInt(),
                false,
                Gravity.CENTER
            )
        )

        val dialog = AlertDialog.Builder(activity)
            .setView(scroll)
            .setCancelable(cancelable)
            .create()

        dialog.setCanceledOnTouchOutside(cancelable)

        if (cancelable) {
            closeButtonRef?.setOnClickListener {
                dialog.dismiss()
            }
        }

        dialog.setOnShowListener {
            dialog.window?.setBackgroundDrawableResource(
                android.R.color.transparent
            )

            dialog.window?.setLayout(
                (activity.resources.displayMetrics.widthPixels *
                    0.92f).toInt(),
                ViewGroup.LayoutParams.WRAP_CONTENT
            )

            scroll.alpha = 0f
            scroll.translationY = dp(activity, 25).toFloat()

            scroll.animate()
                .alpha(1f)
                .translationY(0f)
                .setDuration(450)
                .setInterpolator(
                    AccelerateDecelerateInterpolator()
                )
                .start()
        }

        currentActivationDialog = dialog
        activeDialogRefreshCallback = { latestKey ->
            activity.runOnUiThread {
                if (dialog.isShowing) {
                    applyPurchasedKeyToUi(latestKey)
                }
            }
        }

        dialog.setOnDismissListener {
            pulse.cancel()
            if (currentActivationDialog === dialog) {
                currentActivationDialog = null
                activeDialogRefreshCallback = null
            }
        }

        buyButton.setOnClickListener {
            animatePress(buyButton)
            openPurchaseScreen(activity)
        }

        whatsappButton.setOnClickListener {
            animatePress(whatsappButton)
            openWhatsAppGroup(activity)
        }

        activateButton.setOnClickListener {
            animatePress(activateButton)

            val key = keyInput.text.toString().trim()

            if (key.isEmpty()) {
                keyInput.error = "Enter your activation key"
                return@setOnClickListener
            }

            activateButton.isEnabled = false
            buyButton.isEnabled = false
            whatsappButton.isEnabled = false
            keyInput.isEnabled = false

            activateButton.text = "CHECKING LICENSE..."

            executor.execute {
                val result = sendActivation(
                    key,
                    getDeviceId(activity),
                    activity
                )

                activity.runOnUiThread {

                    if (activity.isFinishing ||
                        (Build.VERSION.SDK_INT >= 17 &&
                            activity.isDestroyed)
                    ) return@runOnUiThread

                    if (result.status == "VALID" &&
                        result.license != null
                    ) {
                        upsertLicense(activity, result.license)
                        consumePendingPurchasedKey(activity)
                        lastStatus = "ACTIVE"

                        activateButton.text = "ACTIVATION SUCCESSFUL"
                        activateButton.setTextColor(WHITE)
                        activateButton.background = rounded(
                            GREEN,
                            dp(activity, 12)
                        )

                        Toast.makeText(
                            activity,
                            "Activation successful!",
                            Toast.LENGTH_LONG
                        ).show()

                        activateButton.postDelayed({
                            if (dialog.isShowing) {
                                dialog.dismiss()
                                onActivated()
                            }
                        }, 700)

                    } else {
                        activateButton.isEnabled = true
                        buyButton.isEnabled = true
                        whatsappButton.isEnabled = true
                        keyInput.isEnabled = true
                        activateButton.text = "ACTIVATE NOW"

                        Toast.makeText(
                            activity,
                            activationMessage(
                                result.status,
                                result.message
                            ),
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }
            }
        }

        dialog.show()
    }

    internal fun openPurchaseScreen(activity: Activity) {
        try {
            val intent = Intent(activity, PackagePurchaseActivity::class.java)
            activity.startActivity(intent)
        } catch (_: Exception) {
            openWebPurchaseFallback(activity)
        }
    }

    internal fun openWebPurchaseFallback(activity: Activity) {
        try {
            val url = PaymentPurchaseSupport.WEB_CHECKOUT_URL
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
            intent.setPackage("com.android.chrome")
            try {
                activity.startActivity(intent)
            } catch (_: Exception) {
                val fallbackIntent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                activity.startActivity(fallbackIntent)
            }
        } catch (_: Exception) {
            Toast.makeText(
                activity,
                "Unable to open buy activation key page in browser",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    internal fun getWhatsAppGroupUrl(context: Context): String {
        val saved = try {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getString(PREF_WHATSAPP_GROUP_URL, null)
                ?.trim()
        } catch (_: Exception) {
            null
        }
        return if (!saved.isNullOrBlank() && saved.startsWith("https://chat.whatsapp.com/")) {
            saved
        } else {
            WHATSAPP_GROUP_URL
        }
    }

    internal fun syncPublicSupportConfigAsync(context: Context) {
        val appCtx = context.applicationContext
        executor.execute {
            var conn: HttpURLConnection? = null
            try {
                conn = (URL(PUBLIC_CONFIG_URL).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 5000
                    readTimeout = 5000
                }
                if (conn.responseCode in 200..299) {
                    val body = BufferedReader(InputStreamReader(conn.inputStream)).use { it.readText() }
                    val obj = JSONObject(body)
                    val remoteUrl = obj.optString("whatsappGroupUrl", "").trim()
                    if (remoteUrl.startsWith("https://chat.whatsapp.com/")) {
                        appCtx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                            .edit()
                            .putString(PREF_WHATSAPP_GROUP_URL, remoteUrl)
                            .apply()
                    }
                }
            } catch (_: Exception) {
                // Keep cached/default WhatsApp group URL when offline.
            } finally {
                conn?.disconnect()
            }
        }
    }

    internal fun buildWhatsAppViewIntent(url: String, packageName: String? = null, newTask: Boolean = false): Intent {
        return Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
            if (!packageName.isNullOrBlank()) {
                setPackage(packageName)
            }
            if (newTask) {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        }
    }

    internal fun openWhatsAppGroup(context: Context, customUrl: String? = null) {
        val targetUrl = customUrl
            ?.trim()
            ?.takeIf { it.startsWith("https://chat.whatsapp.com/") }
            ?: getWhatsAppGroupUrl(context)
        val needsNewTask = context !is Activity

        val waPackages = listOf("com.whatsapp", "com.whatsapp.w4b")
        for (pkg in waPackages) {
            try {
                val waIntent = buildWhatsAppViewIntent(targetUrl, pkg, needsNewTask)
                if (waIntent.resolveActivity(context.packageManager) != null) {
                    context.startActivity(waIntent)
                    return
                }
            } catch (_: Exception) {
                // Try next package or browser fallback.
            }
        }

        try {
            val browserFallback = buildWhatsAppViewIntent(targetUrl, null, needsNewTask).apply {
                addCategory(Intent.CATEGORY_BROWSABLE)
            }
            context.startActivity(browserFallback)
        } catch (_: Exception) {
            Toast.makeText(
                context,
                "Unable to open WhatsApp Group link",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    fun verifySavedLicense(
        context: Context,
        callback: (String) -> Unit
    ) {
        val nowMs = System.currentTimeMillis()
        val licenses = syncLocalExpiries(context, nowMs)

        if (licenses.isEmpty()) {
            lastStatus = "NOT ACTIVATED"
            callback("NO_LICENSE")
            return
        }

        val activeKeys = licenses.filter { isEffectiveActive(it, nowMs) }
        if (activeKeys.isEmpty()) {
            val fallbackStatus = licenses.last().status
            lastStatus = fallbackStatus
            callback(fallbackStatus)
            return
        }

        executor.execute {
            var anyValid = false
            var lastFailureStatus = "ERROR"

            for (saved in activeKeys) {
                val result = sendActivation(
                    saved.key,
                    saved.deviceId,
                    context
                )

                if (result.status == "VALID" && result.license != null) {
                    upsertLicense(context, result.license)
                    anyValid = true
                } else if (
                    result.status == STATUS_INVALID ||
                    result.status == STATUS_REVOKED ||
                    result.status == STATUS_EXPIRED
                ) {
                    markLicenseStatus(context, saved.key, result.status)
                    lastFailureStatus = result.status
                } else {
                    lastFailureStatus = result.status
                }
            }

            val finalStatus = if (anyValid) {
                lastStatus = "ACTIVE"
                lastServerValidationResult = "VALID"
                lastDeviceValidationStatus = "VALID"
                "VALID"
            } else {
                val stillHasLocalActive = hasAccess(context)
                if (stillHasLocalActive && lastFailureStatus == "ERROR") {
                    lastStatus = "ACTIVE"
                    lastServerValidationResult = "OFFLINE (LOCAL)"
                    "VALID"
                } else {
                    lastStatus = lastFailureStatus
                    lastServerValidationResult = lastFailureStatus
                    if (lastFailureStatus == "DEVICE_LIMIT" || lastFailureStatus == "DEVICE_CONFLICT") {
                        lastDeviceValidationStatus = lastFailureStatus
                    }
                    lastFailureStatus
                }
            }

            if (context is Activity) {
                context.runOnUiThread {
                    callback(finalStatus)
                }
            } else {
                callback(finalStatus)
            }
        }
    }

    private data class ActivationResult(
        val status: String,
        val message: String,
        val license: License? = null
    )

    private fun sendActivation(
        key: String,
        deviceId: String,
        context: Context? = null
    ): ActivationResult {

        var connection: HttpURLConnection? = null

        return try {
            connection =
                URL(API_URL).openConnection() as HttpURLConnection

            connection.apply {
                requestMethod = "POST"
                connectTimeout = CONNECT_TIMEOUT
                readTimeout = READ_TIMEOUT
                doOutput = true
                useCaches = false

                setRequestProperty(
                    "Content-Type",
                    "application/json; charset=utf-8"
                )

                setRequestProperty(
                    "Accept",
                    "application/json"
                )
            }

            val appVersion = context?.let {
                try {
                    it.packageManager.getPackageInfo(it.packageName, 0).versionName ?: ""
                } catch (_: Exception) {
                    ""
                }
            }.orEmpty()

            val deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim()
            val body = JSONObject()
                .put("key", key)
                .put("deviceId", deviceId)
                .put("deviceName", deviceName)
                .put("deviceModel", Build.MODEL ?: "")
                .put("osVersion", "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
                .put("appVersion", appVersion)
                .toString()

            connection.outputStream.use { output ->
                output.write(body.toByteArray(Charsets.UTF_8))
                output.flush()
            }

            val code = connection.responseCode

            val stream = if (code in 200..299) {
                connection.inputStream
            } else {
                connection.errorStream
            }

            val responseText = stream?.use { input ->
                BufferedReader(
                    InputStreamReader(input, Charsets.UTF_8)
                ).use {
                    it.readText()
                }
            }.orEmpty()

            val json = try {
                JSONObject(responseText)
            } catch (_: Exception) {
                JSONObject()
            }

            val status = json.optString(
                "status",
                "ERROR"
            ).uppercase(Locale.US)

            val message = json.optString(
                "error",
                json.optString("message", "")
            )

            if (status == "VALID" &&
                json.optBoolean("ok", false)
            ) {
                val expiryString = json.optString(
                    "expiresAt",
                    ""
                )

                val expiry = if (
                    expiryString.isBlank() ||
                    expiryString == "null"
                ) {
                    Long.MAX_VALUE
                } else {
                    parseServerDate(expiryString)
                }

                val activatedAtString = json.optString("activatedAt", "")
                val activatedAtMs = if (activatedAtString.isNotBlank() && activatedAtString != "null") {
                    parseServerDate(activatedAtString)
                } else {
                    System.currentTimeMillis()
                }
                val durationDays = json.optInt("durationDays", 0)
                val paidAmount = json.optInt("paidAmount", 0)

                if (expiry <= System.currentTimeMillis()) {
                    lastServerValidationResult = "EXPIRED"
                    ActivationResult(
                        "EXPIRED",
                        "Activation key expired"
                    )
                } else {
                    lastServerValidationResult = "VALID"
                    lastDeviceValidationStatus = "VALID"
                    ActivationResult(
                        status = "VALID",
                        message = "Activation successful",
                        license = License(
                            key = key,
                            deviceId = deviceId,
                            expiresAt = expiry,
                            status = STATUS_ACTIVE,
                            activatedAt = activatedAtMs,
                            durationDays = durationDays,
                            paidAmount = paidAmount
                        )
                    )
                }

            } else {
                val resolvedStatus = if (status.isBlank()) "ERROR" else status
                lastServerValidationResult = if (resolvedStatus == "ERROR") "SERVER ERROR" else resolvedStatus
                if (resolvedStatus == "DEVICE_LIMIT" || resolvedStatus == "DEVICE_CONFLICT") {
                    lastDeviceValidationStatus = resolvedStatus
                }
                ActivationResult(
                    status = resolvedStatus,
                    message = message.ifBlank {
                        "Server returned HTTP $code"
                    }
                )
            }

        } catch (error: Exception) {
            lastServerValidationResult = "OFFLINE"
            ActivationResult(
                status = "ERROR",
                message = error.localizedMessage
                    ?: "Network or server error"
            )

        } finally {
            connection?.disconnect()
        }
    }

    private fun parseServerDate(value: String): Long {
        val patterns = listOf(
            "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
            "yyyy-MM-dd'T'HH:mm:ss'Z'",
            "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
            "yyyy-MM-dd'T'HH:mm:ssXXX"
        )

        for (pattern in patterns) {
            try {
                val format = SimpleDateFormat(
                    pattern,
                    Locale.US
                ).apply {
                    isLenient = false
                    timeZone = java.util.TimeZone.getTimeZone("UTC")
                }

                val parsed = format.parse(value)

                if (parsed != null) return parsed.time

            } catch (_: Exception) {
                // Try next date format.
            }
        }

        return 0L
    }

    private fun activationMessage(
        status: String,
        detail: String
    ): String {
        return when (status) {
            "INVALID" ->
                "Invalid activation key"

            "REVOKED" ->
                "This activation key has been revoked"

            "EXPIRED" ->
                "This activation key has expired"

            "DEVICE_LIMIT" ->
                "Device limit reached for this key"

            "DEVICE_CONFLICT" ->
                "This device is linked to another key"

            else ->
                detail.ifBlank {
                    "Unable to contact activation server"
                }
        }
    }

    internal fun getStableDeviceId(context: Context): String {
        return getDeviceId(context)
    }

    internal fun setPendingPurchasedKey(context: Context, key: String) {
        val clean = key.trim()
        if (clean.isBlank()) return
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(PREF_PENDING_PURCHASED_KEY, clean)
            .apply()
    }

    internal fun peekPendingPurchasedKey(context: Context): String? {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(PREF_PENDING_PURCHASED_KEY, null)
            ?.trim()
            ?.takeIf { it.isNotBlank() }
    }

    internal fun consumePendingPurchasedKey(context: Context): String? {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val existing = prefs.getString(PREF_PENDING_PURCHASED_KEY, null)?.trim()
        prefs.edit().remove(PREF_PENDING_PURCHASED_KEY).apply()
        return existing?.takeIf { it.isNotBlank() }
    }

    internal fun syncPendingPurchasedKeyToOpenDialog(context: Context): Boolean {
        val key = peekPendingPurchasedKey(context) ?: return false
        val cb = activeDialogRefreshCallback ?: return false
        cb(key)
        return true
    }

    internal fun copyToClipboard(context: Context, value: String): Boolean {
        return try {
            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                ?: return false
            cm.setPrimaryClip(ClipData.newPlainText("Ultra Loader Activation Key", value))
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun getDeviceId(context: Context): String {
        val prefs = context.getSharedPreferences(
            PREFS,
            Context.MODE_PRIVATE
        )

        val saved = prefs.getString(
            PREF_DEVICE_ID,
            null
        )

        if (!saved.isNullOrBlank()) return saved

        val androidId = try {
            Settings.Secure.getString(
                context.contentResolver,
                Settings.Secure.ANDROID_ID
            )
        } catch (_: Exception) {
            null
        }

        val id = androidId?.takeIf {
            it.isNotBlank()
        } ?: UUID.randomUUID().toString()

        prefs.edit()
            .putString(PREF_DEVICE_ID, id)
            .apply()

        return id
    }

    internal fun upsertLicense(
        context: Context,
        license: License
    ) {
        val current = readLicenses(context).toMutableList()
        val idx = current.indexOfFirst { it.key == license.key }
        if (idx >= 0) {
            current[idx] = license
        } else {
            current.add(license)
        }
        writeLicenses(context, current)
    }

    internal fun markLicenseStatus(
        context: Context,
        key: String,
        newStatus: String
    ) {
        val current = readLicenses(context)
        var changed = false
        val updated = current.map { lic ->
            if (lic.key == key && lic.status != newStatus) {
                changed = true
                lic.copy(status = newStatus)
            } else {
                lic
            }
        }
        if (changed) {
            writeLicenses(context, updated)
        }
    }

    private fun writeLicenses(
        context: Context,
        licenses: List<License>
    ) {
        val arr = JSONArray()
        for (lic in licenses) {
            arr.put(
                JSONObject()
                    .put("key", lic.key)
                    .put("deviceId", lic.deviceId)
                    .put("expiresAt", lic.expiresAt)
                    .put("status", lic.status)
                    .put("activatedAt", lic.activatedAt)
                    .put("durationDays", lic.durationDays)
                    .put("paidAmount", lic.paidAmount)
            )
        }

        val encrypted = cipherDelegate.encrypt(
            arr.toString().toByteArray(Charsets.UTF_8)
        )

        context.getSharedPreferences(
            PREFS,
            Context.MODE_PRIVATE
        )
            .edit()
            .putString(
                PREF_LICENSES,
                Base64.encodeToString(
                    encrypted,
                    Base64.NO_WRAP
                )
            )
            .apply()
    }

    private fun readLicenses(context: Context): List<License> {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val result = mutableListOf<License>()

        val multiEncoded = prefs.getString(PREF_LICENSES, null)
        if (!multiEncoded.isNullOrBlank()) {
            try {
                val encrypted = Base64.decode(multiEncoded, Base64.NO_WRAP)
                val plain = cipherDelegate.decrypt(encrypted)
                val arr = JSONArray(String(plain, Charsets.UTF_8))
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val key = obj.optString("key", "")
                    val deviceId = obj.optString("deviceId", "")
                    if (key.isBlank() || deviceId.isBlank()) continue
                    result.add(
                        License(
                            key = key,
                            deviceId = deviceId,
                            expiresAt = obj.optLong("expiresAt", 0L),
                            status = obj.optString("status", STATUS_ACTIVE).ifBlank { STATUS_ACTIVE },
                            activatedAt = obj.optLong("activatedAt", 0L),
                            durationDays = obj.optInt("durationDays", 0),
                            paidAmount = obj.optInt("paidAmount", 0)
                        )
                    )
                }
            } catch (_: Exception) {
            }
        }

        // Migrate any legacy single-key PREF_LICENSE record without dropping existing users.
        val legacyEncoded = prefs.getString(PREF_LICENSE, null)
        if (!legacyEncoded.isNullOrBlank()) {
            try {
                val encrypted = Base64.decode(legacyEncoded, Base64.NO_WRAP)
                val plain = cipherDelegate.decrypt(encrypted)
                val obj = JSONObject(String(plain, Charsets.UTF_8))
                val key = obj.optString("key", "")
                val deviceId = obj.optString("deviceId", "")
                val expiresAt = obj.optLong("expiresAt", 0L)
                if (key.isNotBlank() && deviceId.isNotBlank() && result.none { it.key == key }) {
                    val migrated = License(
                        key = key,
                        deviceId = deviceId,
                        expiresAt = expiresAt,
                        status = if (expiresAt <= System.currentTimeMillis()) STATUS_EXPIRED else STATUS_ACTIVE
                    )
                    result.add(migrated)
                    writeLicenses(context, result)
                }
            } catch (_: Exception) {
            }
        }

        return result
    }

    internal fun clearAllLicensesForTesting(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .remove(PREF_LICENSE)
            .remove(PREF_LICENSES)
            .apply()
    }

    private fun getOrCreateSecretKey(): SecretKey {
        try {
            val keyStore = java.security.KeyStore
                .getInstance("AndroidKeyStore")
                .apply {
                    load(null)
                }

            val existing = keyStore.getKey(
                KEY_ALIAS,
                null
            ) as? SecretKey

            if (existing != null) return existing

            val generator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES,
                "AndroidKeyStore"
            )

            val spec = KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or
                    KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(
                    KeyProperties.BLOCK_MODE_GCM
                )
                .setEncryptionPaddings(
                    KeyProperties.ENCRYPTION_PADDING_NONE
                )
                .setRandomizedEncryptionRequired(true)
                .build()

            generator.init(spec)

            return generator.generateKey()
        } catch (e: Exception) {
            try {
                val keyStore = java.security.KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
                keyStore.deleteEntry(KEY_ALIAS)
            } catch (_: Exception) {}

            val generator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES,
                "AndroidKeyStore"
            )

            val spec = KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or
                    KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build()

            generator.init(spec)
            return generator.generateKey()
        }
    }

    private fun aesGcmEncrypt(plain: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(
            "AES/GCM/NoPadding"
        )

        cipher.init(
            Cipher.ENCRYPT_MODE,
            getOrCreateSecretKey()
        )

        val encrypted = cipher.doFinal(plain)

        return cipher.iv + encrypted
    }

    private fun aesGcmDecrypt(payload: ByteArray): ByteArray {
        require(payload.size > 12) {
            "Invalid encrypted license"
        }

        val iv = payload.copyOfRange(0, 12)

        val encrypted = payload.copyOfRange(
            12,
            payload.size
        )

        val cipher = Cipher.getInstance(
            "AES/GCM/NoPadding"
        )

        cipher.init(
            Cipher.DECRYPT_MODE,
            getOrCreateSecretKey(),
            GCMParameterSpec(128, iv)
        )

        return cipher.doFinal(encrypted)
    }
}
