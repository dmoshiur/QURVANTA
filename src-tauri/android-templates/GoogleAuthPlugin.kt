package com.qurvanta.app

import android.app.Activity
import android.util.Log
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

@InvokeArg
class GoogleSignInArgs {
    var serverClientId: String? = null
}

/**
 * Native Android Google Sign-In via official AndroidX Credential Manager.
 * Opens the system Google Account Picker and returns the verified Google ID token
 * to Firebase Auth (GoogleAuthProvider.credential(idToken)).
 * Never accesses private device email lists or fakes account selection.
 */
@TauriPlugin
class GoogleAuthPlugin(private val activity: Activity) : Plugin(activity) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    @Command
    fun signIn(invoke: Invoke) {
        val args = try {
            invoke.parseArgs(GoogleSignInArgs::class.java)
        } catch (e: Exception) {
            GoogleSignInArgs()
        }

        val webClientId = args.serverClientId?.trim()
        if (webClientId.isNullOrEmpty()) {
            invoke.reject(
                "Google Web Client ID is not configured (set VITE_GOOGLE_WEB_CLIENT_ID in .env before building)."
            )
            return
        }

        val credentialManager = CredentialManager.create(activity)
        val googleIdOption = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(webClientId)
            .setAutoSelectEnabled(false)
            .build()

        val request = GetCredentialRequest.Builder()
            .addCredentialOption(googleIdOption)
            .build()

        scope.launch {
            try {
                val result = credentialManager.getCredential(
                    context = activity,
                    request = request
                )
                val credential = result.credential
                if (credential is CustomCredential &&
                    credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                ) {
                    val googleToken = GoogleIdTokenCredential.createFrom(credential.data)
                    val out = JSObject()
                    out.put("idToken", googleToken.idToken)
                    out.put("displayName", googleToken.displayName ?: "")
                    out.put("email", googleToken.id)
                    invoke.resolve(out)
                } else {
                    invoke.reject("Unsupported credential type returned by Android Credential Manager.")
                }
            } catch (e: GetCredentialCancellationException) {
                invoke.reject("Google sign-in was cancelled.")
            } catch (e: GoogleIdTokenParsingException) {
                Log.e("GoogleAuthPlugin", "Invalid Google ID token response", e)
                invoke.reject("Failed to parse Google ID token.")
            } catch (e: GetCredentialException) {
                Log.e("GoogleAuthPlugin", "Credential Manager error", e)
                invoke.reject("Google Sign-In failed: ${e.message ?: "unknown error"}")
            } catch (e: Exception) {
                Log.e("GoogleAuthPlugin", "Unexpected Google Sign-In error", e)
                invoke.reject("Google Sign-In error: ${e.message ?: "unknown error"}")
            }
        }
    }
}
