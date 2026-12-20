package com.apumsw1.ultraloader

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.ResolveInfo
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class WhatsAppSupportTest {

    private lateinit var context: Context

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        context.getSharedPreferences("ultra_loader_activation_v1", Context.MODE_PRIVATE)
            .edit()
            .clear()
            .commit()
    }

    @Test
    fun defaultWhatsAppGroupUrlMatchesExactRequiredInvite() {
        val expected = "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2"
        assertEquals(expected, ActivationManager.WHATSAPP_GROUP_URL)
        assertEquals(expected, ActivationManager.getWhatsAppGroupUrl(context))
        assertFalse(ActivationManager.WHATSAPP_GROUP_URL.contains("t.me"))
    }

    @Test
    fun getWhatsAppGroupUrlHonorsValidCachedConfigAndRejectsInvalidUrls() {
        val prefs = context.getSharedPreferences("ultra_loader_activation_v1", Context.MODE_PRIVATE)
        prefs.edit().putString("cached_whatsapp_group_url", "https://t.me/ultraloader").commit()
        assertEquals(
            "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2",
            ActivationManager.getWhatsAppGroupUrl(context)
        )

        val customWa = "https://chat.whatsapp.com/CustomGroup123"
        prefs.edit().putString("cached_whatsapp_group_url", customWa).commit()
        assertEquals(customWa, ActivationManager.getWhatsAppGroupUrl(context))
    }

    @Test
    fun openWhatsAppGroupFallsBackToBrowsableActionViewWhenWhatsAppNotInstalled() {
        val activity = Robolectric.buildActivity(Activity::class.java).create().get()
        ActivationManager.openWhatsAppGroup(activity)

        val launched = Shadows.shadowOf(activity).nextStartedActivity
        assertNotNull(launched)
        assertEquals(Intent.ACTION_VIEW, launched.action)
        assertEquals(
            "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2",
            launched.dataString
        )
        assertNull(launched.`package`)
        assertTrue(launched.hasCategory(Intent.CATEGORY_BROWSABLE))
    }

    @Test
    fun openWhatsAppGroupTargetsWhatsAppPackageWhenInstalled() {
        val activity = Robolectric.buildActivity(Activity::class.java).create().get()
        val pmShadow = Shadows.shadowOf(activity.packageManager)
        val targeted = ActivationManager.buildWhatsAppViewIntent(
            ActivationManager.WHATSAPP_GROUP_URL,
            "com.whatsapp",
            false
        )
        val resolveInfo = ResolveInfo().apply {
            activityInfo = ActivityInfo().apply {
                packageName = "com.whatsapp"
                name = "com.whatsapp.Main"
            }
        }
        pmShadow.addResolveInfoForIntent(targeted, resolveInfo)

        ActivationManager.openWhatsAppGroup(activity)

        val launched = Shadows.shadowOf(activity).nextStartedActivity
        assertNotNull(launched)
        assertEquals(Intent.ACTION_VIEW, launched.action)
        assertEquals("com.whatsapp", launched.`package`)
        assertEquals(
            "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2",
            launched.dataString
        )
    }
}
