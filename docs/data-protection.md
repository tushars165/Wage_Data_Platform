# Data protection review

What personal and sensitive data the platform holds, how it is protected, and what still needs a decision before real supplier data is loaded. This is a technical summary to support a review by the organization's privacy and legal owners. It is not legal advice.

## Data held

| Data | Where | Sensitivity |
|---|---|---|
| User name, email address, role, organization, supplier and facility access | `users` table | Personal data |
| Password | `users.password_hash` (scrypt; the password itself is never stored) | Credential |
| Sessions and password links | `sessions`, `password_tokens` (SHA-256 hashes of the tokens only) | Credential |
| Wage reports: headcounts and pay amounts per worker category, per facility | `wage_reports` | Commercially sensitive. Aggregated by category, not per worker. |
| Supporting documents (payroll summaries, payslips) | File contents in `document_files` (or under `FILES_DIR` with `FILE_STORAGE=disk`); names and types in `supporting_documents` | **May contain personal data of workers**, depending on what suppliers upload |
| Activity log: who did what and when | `activity_logs` | Personal data (user actions) |

## Protections in place

- **Access:** every request is checked on the server by role and data scope (organization → partner → supplier → permitted facilities). Users only receive records they may see.
- **Sign-in:** hashed passwords, httpOnly `Secure` session cookies, a required header against cross-site request forgery, sign-in rate limits, and answers that do not reveal which emails have accounts.
- **Records:** validated on every save. Submitted reports and published methodology and template versions cannot change. The activity log is append-only.
- **Transport:** HTTPS (HSTS when cookies are secure). Database connections should use `sslmode=require`.
- **Logs:** cookies and authorization headers are redacted; request bodies are not logged.
- **Files:** served only to people with access to the report, with `Content-Security-Policy: sandbox`, and downloaded rather than displayed unless they are PDF or image files.

## Decisions needed before real data

1. **Retention.** How long to keep reports, documents, activity logs and closed accounts. The platform has no automatic deletion yet; add a scheduled job once periods are agreed.
2. **Supporting documents.** Whether payslips with named workers may be uploaded at all. If not, say so in the upload screen and in supplier agreements. If they may, document the lawful basis, and consider encrypting the storage volume and limiting who can open documents.
3. **Data subject requests.** Who handles access and deletion requests, and how. Today, export and deletion are done directly in the database (see below).
4. **Processors and location.** Record the hosting, database, email and storage providers, their regions, and the data processing agreements in place.
5. **Breach response.** Who is notified, and within what time, if data is exposed.

## Handling requests today

- **Export a user's data:** select from `users`, `activity_logs` (by `actor_id`) and `sessions` for that user ID.
- **Delete a user:** set `active = false` in the database (the account can no longer sign in and the activity history stays readable), or remove the row; its sessions and password links are removed with it.
- **Remove a document:** delete it from the report in the app before submission. After submission, delete the `supporting_documents` row and its file: the `document_files` row with key `document:<id>` (with disk storage, that key hashed to a path under `FILES_DIR`).
