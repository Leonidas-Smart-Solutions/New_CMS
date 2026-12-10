# Test steps: email attachments, shared email files, employee and company documents

Manual checks for the changes made after commit `a917341`. Go through the sections in order and tick each item (change `- [ ]` to `- [x]`). If something fails, note the **test ID** (e.g. `SF-04`), the role you were logged in as, and what you saw.

Automated tests cover the rules behind these screens: `npm test` (66 tests in `tests/`). The steps below check what the automated tests can't: the real screens, Cloudinary and the mailbox.

---

## Before you start

| # | Do this | How to check |
| --- | --- | --- |
| 1 | Cloudinary settings are in `.env.local`: `CLOUDINARY_CLOUD_NAME` (the real cloud name), `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER` | Uploads fail with "File storage isn't set up yet" if they're missing |
| 2 | The company mailbox is set up (`MAIL_USER`, `MAIL_PASSWORD`) | Settings → Email → Sending mailbox shows **Set up** |
| 3 | `npm install` has been run, then the dev server **restarted** | Old servers keep old database models |
| 4 | Test users exist: **Admin**, **Manager**, **BDR**, **HR**, and one employee on the **international** market | Employee Management |
| 5 | In **Roles & Permissions**, tick for **HR**: *See employees' documents*, *Upload and delete employees' documents*, *Upload and remove company documents*. Tick for **Manager**: *Manage the shared email files* | Existing roles don't get new permissions automatically |
| 6 | One lead with an email address you can read (your own) | Leads |
| 7 | Some test files: a small PDF (< 1 MB), a PDF of 10–15 MB, an `.exe` or `.html` file, a JPG, a Word or Excel file | — |

**Tip:** use a normal window for Admin and private windows (or other browsers) for the other roles.

---

## 1. Settings → Email (Admin)

- [ ] **ET-01** Settings → Email → *Expected:* page "Outreach email" with the **Message** box (Write / Preview), **Company details**, and on the right **Sending mailbox** and **Shared files**. No sideways scrollbar.
- [ ] **ET-02** Click in the email text, then click **Insert → Lead → Company** → *Expected:* `{{companyName}}` is added where the cursor was.
- [ ] **ET-03** Click in the Subject, then click **Insert → Sender → Name** → *Expected:* `{{senderName}}` goes into the Subject, not the text.
- [ ] **ET-04** Click **Preview** → *Expected:* the email as a lead sees it: From (your name and the mailbox address), To "Priya Sharma · Sharma Textiles", the subject and text with every `{{…}}` filled in.
- [ ] **ET-05** Type `{{compnyName}}` (a typo) in the text → *Expected:* an amber warning says it isn't a known field and will be left blank.
- [ ] **ET-06** Change anything → *Expected:* a bar appears at the bottom: "You have unsaved changes" with **Discard** and **Save changes**.
- [ ] **ET-07** Click **Discard** → *Expected:* back to the saved text; the bar disappears.
- [ ] **ET-08** Change the text, then reload the page → *Expected:* the browser asks whether to leave the page.
- [ ] **ET-09** Clear the Subject and click **Save changes** → *Expected:* an error under Subject; nothing is saved.
- [ ] **ET-10** Set Website to `www.example.com` (no https) and save → *Expected:* "Start the website with https://".
- [ ] **ET-11** Make a valid change and save → *Expected:* "Saved. New emails will use this template." Reload → the change is still there.
- [ ] **ET-12** Click **Send a test email** → *Expected:* a green message; the test email arrives in the mailbox.

## 2. Shared email files (Admin / Manager)

- [ ] **SF-01** Settings → Email → Shared files → **Add file** → pick the small PDF → *Expected:* a name box appears in the list, filled from the file name (no browser pop-up).
- [ ] **SF-02** Change the name to "Company brochure" → **Upload** → *Expected:* it appears in the list with its file name and size.
- [ ] **SF-03** Press **Esc** in the name box while adding → *Expected:* cancelled, nothing uploaded.
- [ ] **SF-04** Click **Rename** → change the name → press **Enter** → *Expected:* the new name shows. Reload → it's kept.
- [ ] **SF-05** Click **Set default** → *Expected:* "attached by default" shows under the file. Click **Unset default** → it goes away.
- [ ] **SF-06** Try to add the `.exe` file → *Expected:* "This file type can't be attached…"; nothing is added.
- [ ] **SF-07** Try to add a file over 10 MB → *Expected:* "… is larger than 10 MB".
- [ ] **SF-08** Cloudinary → Media Library → Folders → `<CLOUDINARY_FOLDER>/email/library/` → *Expected:* the uploaded file is there.
- [ ] **SF-09** As **Manager**: open **Generate email** on a lead → *Expected:* Shared files shows **Add file**, **Rename**, **Set default** and **Remove**.
- [ ] **SF-10** As **BDR**: open **Generate email** → *Expected:* shared files can be ticked, but there's no Add file / Rename / Remove.
- [ ] **SF-11** As **BDR**, call the API directly (browser console): `fetch("/api/emails/files", {method: "POST", body: new FormData()}).then(r => r.status)` → *Expected:* `403`.

## 3. Sending email with attachments (BDR)

- [ ] **EM-01** Make "Company brochure" the default (SF-05). As BDR, open a lead → **Generate email** → *Expected:* under Shared files, **Company brochure** is already ticked.
- [ ] **EM-02** Click **Send now** → *Expected:* "sent" message. The email arrives with the brochure attached and it opens.
- [ ] **EM-03** The email is in the mailbox's **Sent** folder, with the attachment.
- [ ] **EM-04** Generate again, untick the brochure, click **Attach file** under "This email only" → pick a JPG → send → *Expected:* only the JPG is attached.
- [ ] **EM-05** Attach two files that together are over 15 MB → *Expected:* "Attachments together must be 15 MB or smaller".
- [ ] **EM-06** Attach 9 files in total → *Expected:* "Attach at most 8 files".
- [ ] **EM-07** Open the send window, then (as Admin, in another window) **Remove** the ticked shared file, then click **Send now** → *Expected:* "An attached file is no longer available…"; nothing is sent.
- [ ] **EM-08** Leads → Email (bulk page) → choose 2 leads → tick the brochure → send → *Expected:* both emails go out (about 5 seconds apart), each with the brochure.
- [ ] **EM-09** Bulk-queue emails with the brochure, then remove the brochure from Shared files while they're still queued → *Expected:* the queued emails still go out with the brochure.

## 4. Employee documents (HR)

- [ ] **ED-01** As **HR**: Employee Management → a row → **Documents** → *Expected:* a window with an upload form and "No documents yet".
- [ ] **ED-02** Upload with no type chosen → *Expected:* the Upload button stays disabled.
- [ ] **ED-03** Choose type "PAN card", title "PAN", a PDF → **Upload** → *Expected:* it appears in the list with "by <HR name>".
- [ ] **ED-04** Upload the `.exe` → *Expected:* "Upload a PDF, image (JPG, PNG, WEBP), Word or Excel file".
- [ ] **ED-05** Click **Open** → *Expected:* the file opens in a new tab. **Download** → it downloads with its original name.
- [ ] **ED-06** Copy the Cloudinary address from the opened tab and open it again after 6 minutes → *Expected:* it no longer works (the link expires after 5 minutes).
- [ ] **ED-07** Cloudinary → Media Library → `<CLOUDINARY_FOLDER>/employee-documents/<employee id>/` → *Expected:* the file is there.
- [ ] **ED-08** Log in as **that employee** → bell icon → *Expected:* "Document added" notification. **Profile** → "My documents" lists it. They can Open and Download but there's no Delete.
- [ ] **ED-09** As HR, **Delete** the document → *Expected:* it disappears, and from Cloudinary too.
- [ ] **ED-10** As **BDR**: Employee Management isn't in the menu, and `/api/users/<another user's id>/documents` in the address bar returns an error.
- [ ] **ED-11** As **HR** who only works on the domestic market: an international employee's documents can't be opened.
- [ ] **ED-12** As **HR** (without the admin powers): the **Admin** user's documents can't be opened.
- [ ] **ED-13** Settings → Audit log → *Expected:* entries for the upload, open/download (shown as Export) and delete.

## 5. Company documents (HR / everyone)

- [ ] **CD-01** As **any employee** → sidebar → HR → **Documents** → *Expected:* "Company documents" and "My documents" sections.
- [ ] **CD-02** As **HR** → **Upload document** → choose a PDF → *Expected:* the title fills in from the file name.
- [ ] **CD-03** Type "Policy", title "Leave policy 2027", Visible to "Everyone", keep **Notify** ticked → **Upload** → *Expected:* it appears in the table with a "Policy" badge and "Everyone".
- [ ] **CD-04** As **BDR** → bell → *Expected:* "New company document" → click it → opens the Documents page. The policy is listed (without a "Visible to" column and without Remove).
- [ ] **CD-05** As BDR, **Open** and **Download** the policy → *Expected:* both work.
- [ ] **CD-06** As HR, upload a "Holiday list" visible to **Domestic team** with Notify unticked → *Expected:* domestic employees see it and get no notification. The **international** employee doesn't see it.
- [ ] **CD-07** As HR who only works on domestic: the "Visible to" list has no "International team".
- [ ] **CD-08** Search "leave" and filter by type → *Expected:* the table narrows down; "No documents match" when nothing fits.
- [ ] **CD-09** As HR, **Remove** a document → confirm → *Expected:* gone for everyone, and from Cloudinary (`<CLOUDINARY_FOLDER>/company-documents/`).
- [ ] **CD-10** As BDR, call `fetch("/api/documents", {method: "POST", body: new FormData()}).then(r => r.status)` in the console → *Expected:* `403`.
- [ ] **CD-11** Untick *Upload and remove company documents* for HR in Roles → as HR, reload Documents → *Expected:* no Upload button and no Remove.

## 6. Housekeeping

- [ ] **HK-01** Attach a file in the send window, close the window without sending, and wait a day (or run the reminders cron) → *Expected:* the unused upload is deleted from Cloudinary.
- [ ] **HK-02** Remove a shared file that no queued email uses → *Expected:* it disappears from the list now and from Cloudinary within about an hour.
- [ ] **HK-03** Dark mode (top bar toggle) on Settings → Email and Documents → *Expected:* everything readable, no white boxes.
- [ ] **HK-04** Narrow the browser to phone width on Settings → Email and Documents → *Expected:* the side boxes move below and nothing overflows sideways.
