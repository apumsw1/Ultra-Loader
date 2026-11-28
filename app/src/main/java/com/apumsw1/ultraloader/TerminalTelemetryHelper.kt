package com.apumsw1.ultraloader

import android.os.SystemClock
import androidx.lifecycle.LiveData
import androidx.lifecycle.MutableLiveData
import java.net.URI
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

object TerminalSanitizer {

    private val FORBIDDEN_AUTH_REGEX = Regex(
        """\b(LOGIN|LOGOUT|LOGGED[\s_-]?IN|LOGGED[\s_-]?OUT|SIGN[\s_-]?IN|SIGN[\s_-]?OUT|LOGIN[\s_-]?FORM|PASSWORD)\b""",
        RegexOption.IGNORE_CASE
    )

    private val PORTAL_WORD_REGEX = Regex(
        """\bPORTAL\b""",
        RegexOption.IGNORE_CASE
    )

    private val HOST_REGEX = Regex(
        """^([a-z0-9-]+\.)+[a-z]{2,24}$|^(\d{1,3}\.){3}\d{1,3}$""",
        RegexOption.IGNORE_CASE
    )

    fun containsForbiddenAuthWords(raw: String?): Boolean {
        if (raw.isNullOrBlank()) return false
        return FORBIDDEN_AUTH_REGEX.containsMatchIn(raw)
    }

    fun sanitize(raw: String?, allowPortalWord: Boolean): String? {
        if (raw.isNullOrBlank()) return null
        val cleaned = raw.trim().replace(Regex("""\s+"""), " ")
        if (cleaned.isBlank()) return null
        if (containsForbiddenAuthWords(cleaned)) return null
        if (!allowPortalWord && PORTAL_WORD_REGEX.containsMatchIn(cleaned)) return null
        return cleaned
    }

    fun extractCleanDomain(rawUrlOrText: String?): String? {
        if (rawUrlOrText.isNullOrBlank()) return null
        val trimmed = rawUrlOrText.trim()
        if (trimmed.contains(" ") || trimmed.contains("\n") || trimmed.contains("\t")) return null

        val lower = trimmed.lowercase(Locale.ROOT)
        if (lower.startsWith("about:") ||
            lower.startsWith("chrome:") ||
            lower.startsWith("chrome-error:") ||
            lower.startsWith("edge:") ||
            lower.startsWith("moz-extension:") ||
            lower.startsWith("data:") ||
            lower.startsWith("javascript:") ||
            lower.startsWith("file:") ||
            lower.startsWith("intent:") ||
            lower.startsWith("market:")
        ) {
            return null
        }

        val withScheme = if (lower.startsWith("http://") || lower.startsWith("https://")) {
            trimmed
        } else {
            "https://$trimmed"
        }

        val host = try {
            val uri = URI(withScheme)
            if (!uri.userInfo.isNullOrBlank()) return null
            uri.host?.lowercase(Locale.ROOT)?.trimEnd('.')
        } catch (_: Exception) {
            null
        } ?: return null

        if (host.isBlank() || !HOST_REGEX.matches(host)) return null
        val simplified = when {
            host.startsWith("www.") -> host.removePrefix("www.")
            host.startsWith("m.") && host.count { it == '.' } >= 2 -> host.removePrefix("m.")
            else -> host
        }
        return if (HOST_REGEX.matches(simplified)) simplified else null
    }

    fun formatSizeCompact(bytes: Long): String {
        if (bytes <= 0L) return "0B"
        val kb = bytes / 1024.0
        val mb = kb / 1024.0
        val gb = mb / 1024.0
        return when {
            gb >= 1.0 -> String.format(Locale.US, "%.2fGB", gb)
            mb >= 1.0 -> String.format(Locale.US, "%.1fMB", mb)
            kb >= 1.0 -> String.format(Locale.US, "%.1fKB", kb)
            else -> "${bytes}B"
        }
    }

    fun formatDurationHms(elapsedMs: Long): String {
        val totalSec = (elapsedMs / 1000L).coerceAtLeast(0L)
        val hours = totalSec / 3600L
        val mins = (totalSec % 3600L) / 60L
        val secs = totalSec % 60L
        return if (hours > 0L) {
            String.format(Locale.US, "%02d:%02d:%02d", hours, mins, secs)
        } else {
            String.format(Locale.US, "%02d:%02d", mins, secs)
        }
    }

    fun formatWallTimeHms(epochMs: Long): String {
        if (epochMs <= 0L) return "--:--:--"
        return try {
            SimpleDateFormat("HH:mm:ss", Locale.US).format(Date(epochMs))
        } catch (_: Exception) {
            "--:--:--"
        }
    }
}

object TerminalMonitorBus {
    private val _visitedDomainEvent = MutableLiveData<Pair<String, String>?>()
    val visitedDomainEvent: LiveData<Pair<String, String>?> get() = _visitedDomainEvent

    private val _foregroundAppEvent = MutableLiveData<String?>()
    val foregroundAppEvent: LiveData<String?> get() = _foregroundAppEvent

    @Volatile
    private var lastDomain: String? = null

    @Volatile
    private var lastDomainSource: String? = null

    @Volatile
    private var lastAppLabel: String? = null

    fun postVisitedDomain(rawUrlOrHost: String?, source: String): String? {
        val clean = TerminalSanitizer.extractCleanDomain(rawUrlOrHost) ?: return null
        if (clean == lastDomain && source == lastDomainSource) return clean
        lastDomain = clean
        lastDomainSource = source
        _visitedDomainEvent.postValue(clean to source)
        return clean
    }

    fun postForegroundApp(packageName: String?): String? {
        if (packageName.isNullOrBlank()) return null
        val label = friendlyAppLabel(packageName)
        if (label == lastAppLabel) return label
        lastAppLabel = label
        _foregroundAppEvent.postValue(label)
        return label
    }

    fun friendlyAppLabel(packageName: String): String {
        return when (packageName.lowercase(Locale.ROOT)) {
            "com.apumsw1.ultraloader" -> "ULTRA LOADER"
            "com.fast.free.unblock.thunder.vpn" -> "THUNDER VPN"
            "com.android.vpndialogs" -> "VPN DIALOG"
            "com.android.chrome", "com.chrome.beta", "com.chrome.dev" -> "CHROME"
            "com.sec.android.app.sbrowser" -> "SAMSUNG BROWSER"
            "org.mozilla.firefox" -> "FIREFOX"
            "com.microsoft.emmx" -> "EDGE"
            "com.brave.browser" -> "BRAVE"
            "com.opera.browser", "com.opera.mini.native" -> "OPERA"
            "com.duckduckgo.mobile.android" -> "DUCKDUCKGO"
            "com.google.android.youtube" -> "YOUTUBE"
            else -> packageName.substringAfterLast('.').uppercase(Locale.US)
        }
    }

    fun resetForTesting() {
        lastDomain = null
        lastDomainSource = null
        lastAppLabel = null
        _visitedDomainEvent.postValue(null)
        _foregroundAppEvent.postValue(null)
    }
}

class RealTerminalFeed(
    private val accentCyan: Int,
    private val accentGreen: Int,
    private val accentRed: Int
) {
    private val eventQueue = ArrayDeque<Pair<String, Int>>()
    private val historyLog = ArrayDeque<String>()
    private var lastPushedLine: String? = null
    private var tickerSlot = 0

    @Volatile var rxSpeedBps: Long = 0L
    @Volatile var txSpeedBps: Long = 0L
    @Volatile var totalDownloadBytes: Long = 0L
    @Volatile var totalUploadBytes: Long = 0L

    @Volatile var networkTransport: String = "CHECKING"
    @Volatile var internetValidated: Boolean = false
    @Volatile var lastInternetCheckResult: String = "PENDING"
    @Volatile var lastGoogleRefreshResult: String = "IDLE"

    @Volatile var vpnConnected: Boolean = false
    @Volatile var vpnConnectedAtWallMs: Long = 0L
    @Volatile var vpnConnectedAtElapsedMs: Long = 0L
    @Volatile var preVpnPublicIp: String? = null
    @Volatile var preVpnGeo: String? = null
    @Volatile var vpnPublicIp: String? = null
    @Volatile var vpnGeo: String? = null
    @Volatile var ipFetchUnavailable: Boolean = false

    @Volatile var batteryPercent: Int = -1
    @Volatile var chargingStatus: String = "CHECKING"
    @Volatile var availRamMb: Long = -1L
    @Volatile var totalRamMb: Long = -1L
    @Volatile var lowMemory: Boolean = false
    @Volatile var powerSaveMode: Boolean = false
    @Volatile var appActivityStatus: String = "APP: ULTRA LOADER [FG]"
    @Volatile var extMonitorPermissionGranted: Boolean = false
    @Volatile var lastVisitedDomain: String? = null
    @Volatile var lastDomainSource: String? = null

    @Volatile var licenseMaskedKey: String = "CHECKING"
    @Volatile var licenseLocalStatus: String = "CHECKING"
    @Volatile var licenseExpirySummary: String = "CHECKING"
    @Volatile var licenseServerStatus: String = "UNCHECKED"
    @Volatile var licenseDeviceStatus: String = "CHECKING"

    fun getSeedLines(): List<Pair<String, Int>> {
        return listOf(
            "SYS: LIVE MONITOR READY" to accentCyan,
            "NET: READING STATE..." to accentCyan,
            "LIC: CHECKING KEY..." to accentCyan
        )
    }

    @Synchronized
    fun pushEvent(rawLine: String, color: Int = accentCyan, allowPortalWord: Boolean = false): Boolean {
        val safe = TerminalSanitizer.sanitize(rawLine, allowPortalWord = allowPortalWord) ?: return false
        if (safe == lastPushedLine) return false
        lastPushedLine = safe
        if (eventQueue.size >= 48) {
            eventQueue.removeFirst()
        }
        eventQueue.addLast(safe to color)
        recordHistory(safe)
        return true
    }

    @Synchronized
    fun nextLine(
        nowWallMs: Long = System.currentTimeMillis(),
        nowElapsedMs: Long = SystemClock.elapsedRealtime()
    ): Pair<String, Int> {
        if (eventQueue.isNotEmpty()) {
            return eventQueue.removeFirst()
        }

        val line = buildTickerLine(tickerSlot, nowWallMs, nowElapsedMs)
        tickerSlot = (tickerSlot + 1) % 8
        recordHistory(line.first)
        return line
    }

    @Synchronized
    fun pendingEventCount(): Int = eventQueue.size

    @Synchronized
    fun snapshotHistory(): List<String> = historyLog.toList()

    private fun recordHistory(line: String) {
        if (historyLog.size >= 60) {
            historyLog.removeFirst()
        }
        historyLog.addLast(line)
    }

    private fun buildTickerLine(
        slot: Int,
        nowWallMs: Long,
        nowElapsedMs: Long
    ): Pair<String, Int> {
        return when (slot) {
            0 -> {
                val dl = TerminalSanitizer.formatSizeCompact(rxSpeedBps)
                val ul = TerminalSanitizer.formatSizeCompact(txSpeedBps)
                val tot = TerminalSanitizer.formatSizeCompact(totalDownloadBytes + totalUploadBytes)
                "SPD:DL $dl/s UL $ul/s TOT $tot" to accentGreen
            }
            1 -> {
                val inet = if (internetValidated) "ON" else "OFF"
                val color = if (internetValidated) accentGreen else accentRed
                "NET:$networkTransport INET:$inet CHK:$lastInternetCheckResult" to color
            }
            2 -> {
                if (vpnConnected) {
                    val atStr = TerminalSanitizer.formatWallTimeHms(vpnConnectedAtWallMs)
                    val upMs = if (vpnConnectedAtElapsedMs > 0L && nowElapsedMs >= vpnConnectedAtElapsedMs) {
                        nowElapsedMs - vpnConnectedAtElapsedMs
                    } else {
                        0L
                    }
                    val upStr = TerminalSanitizer.formatDurationHms(upMs)
                    "VPN:ON @$atStr UP:$upStr" to accentGreen
                } else {
                    "VPN:OFF | GOOGLE:$lastGoogleRefreshResult" to accentCyan
                }
            }
            3 -> {
                if (vpnConnected) {
                    val pre = preVpnPublicIp ?: "UNAVAILABLE"
                    val post = vpnPublicIp ?: if (ipFetchUnavailable) "UNAVAILABLE" else "CHECKING"
                    "IP PRE:$pre VPN:$post" to if (vpnPublicIp != null) accentGreen else accentCyan
                } else {
                    val pre = preVpnPublicIp ?: if (ipFetchUnavailable) "UNAVAILABLE" else "CHECKING"
                    val geo = preVpnGeo?.takeIf { it.isNotBlank() }?.let { " ($it)" }.orEmpty()
                    "PRE-VPN IP:$pre$geo" to if (preVpnPublicIp != null) accentCyan else accentRed
                }
            }
            4 -> {
                val batStr = if (batteryPercent in 0..100) "$batteryPercent%" else "N/A"
                val ramStr = if (availRamMb >= 0L) "${availRamMb}MB" else "N/A"
                val pwr = if (powerSaveMode) " PSAVE" else ""
                "BAT:$batStr $chargingStatus RAM:$ramStr$pwr" to if (lowMemory) accentRed else accentCyan
            }
            5 -> {
                val dom = lastVisitedDomain
                when {
                    dom != null -> "SITE:$dom [$lastDomainSource]" to accentGreen
                    !extMonitorPermissionGranted -> "BROWSER EXT:PERMISSION REQ" to accentCyan
                    else -> "BROWSER:NO ACTIVE DOMAIN" to accentCyan
                }
            }
            6 -> {
                "KEY:$licenseMaskedKey [$licenseLocalStatus] SRV:$licenseServerStatus" to
                    if (licenseLocalStatus == "ACTIVE") accentGreen else accentRed
            }
            else -> {
                val extra = if (!extMonitorPermissionGranted && appActivityStatus.contains("ULTRA LOADER")) {
                    " | EXT:PERM REQ"
                } else {
                    ""
                }
                "EXP:$licenseExpirySummary DEV:$licenseDeviceStatus$extra" to accentCyan
            }
        }.let { raw ->
            val safe = TerminalSanitizer.sanitize(raw.first, allowPortalWord = false)
                ?: "SYS: TELEMETRY ACTIVE"
            safe to raw.second
        }
    }
}
