# SpamShield for Gmail

The Chrome extension scans Gmail messages present when you select **Scan mailbox**. It covers received, archived, sent and existing spam messages and excludes Drafts and Trash. The SpamShield API on your computer classifies message text. Suspected spam gets a red **SpamShield Red Flag** label in Gmail. You can review flagged messages by selecting that label.

The extension only adds its own label, leaves the Gmail Spam folder and message read status alone, and sends no email. Pause or resume from the extension popup. Progress is saved in the Chrome profile. Run another scan to cover messages that arrive later.

## Local setup

1. Start the trained SpamShield API with `python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000`.
2. Open `chrome://extensions`, turn on Developer mode, and load the `extension` folder unpacked. Copy the extension ID shown by Chrome.
3. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project, enable the Gmail API, and configure the OAuth consent screen. For an external app in testing, add your Gmail account as a test user.
4. Create a **Chrome Extension** OAuth client for the ID copied in step 2. Add this property to `extension/manifest.json`, using that client's ID. A client secret is unnecessary.

   ```json
   "oauth2": {
     "client_id": "YOUR_CLIENT_ID.apps.googleusercontent.com",
     "scopes": ["https://www.googleapis.com/auth/gmail.modify"]
   }
   ```

5. Reload the extension in Chrome. Open it from the Extensions menu, click **Connect Gmail**, review Google's permission prompt, and verify the email address in the popup. Then select **Scan mailbox**.

See [Chrome extension OAuth setup](https://developer.chrome.com/docs/extensions/how-to/integrate/oauth) and [Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes). Google classifies Gmail Modify as restricted, and verification or administrator approval can apply for distribution or managed accounts.

## Data and operation

- Gmail authorization tokens are managed by Chrome Identity. The extension does not send them to SpamShield.
- Only the subject and text body go to the local API at `127.0.0.1:8000`. Attachments are excluded from scoring. Gmail snippet text is used when normal body text is unavailable.
- The extension stores scan counters, the current mailbox address and pagination metadata locally. It does not store email bodies or subjects.
- The extension reuses the model's Spam classification and never removes a previous red label. Gmail can show a label on a conversation when any message in it has the label.
- Large scans can continue with the popup closed while Chrome and the local API are running. Authorization, quota or connection failures pause the scan so it can be resumed.
- This build supports one connected Gmail account at a time. It does not run periodic scans for newly arrived messages.

To test paginated scans and message parsing without mailbox access, run `node --test tests/gmail-extension.test.js` from the project root.
