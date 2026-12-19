package com.bigsis.app

import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(BigSisPlugin::class.java)
        super.onCreate(savedInstanceState)
    }

    companion object {
        /** Route inside the web UI to open, e.g. "/contact/c1" (from the bubble or a notification). */
        const val EXTRA_ROUTE = "bigsis_route"
    }
}
