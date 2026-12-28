# Withdrawn documents

**Do not send anything in this folder to a lawyer, a payment company, a backer, an investor, a sponsor, an artist or a regulator.**

These files were written in January 2026. They say BlazeTV was finished, tested, live and approved by a lawyer. It was not. When the code from that time was run in December 2026, it did not build, its server could not start, none of the 7 features worked from start to finish, and there was no payment company connected.

They are kept so that nobody has to guess what was said. If any of them has already been sent to someone, tell that person it was wrong and that it is withdrawn.

What is true today is in the [main README](../../README.md) and in [docs/pitch](../pitch).

## What is false in each file

### Said it was live or ready

| File | What it says that isn't true |
|---|---|
| `PRODUCTION_GO_LIVE.md` | "Deployment complete", every check passing, 23+ API endpoints, 3 payment processors with real money on, and "Counsel approved". There was no working server, no payment processor, and another file dated later still says the lawyer had not answered. |
| `GO_LIVE_ANNOUNCEMENT.md` | "We are live in production. All systems operational." The only public pages were a Spotify login page and a click-through mock-up. |
| `LAUNCH_STATUS.md` | "Fully developed, tested, documented", 7 features and 23 endpoints. 8 endpoints existed and 5 of those did nothing. |
| `LAUNCH_FINAL_STATUS.txt` | "Project complete", 7 features "implemented, tested, ready". None worked. |
| `FINAL_SUMMARY.txt` | "Production ready", with payments, security checks and proofs in place. None of these existed. |
| `EXECUTION_SUMMARY.md` | 23 endpoints "deployed", 2,500+ lines of server code, rollback "tested". There were 235 lines under `server/`, and nothing had been deployed. |
| `OPTION_1_READY.md` | "Deployment successful, videos playing, creator badges showing". That was example text, not a result. |
| `PR_METADATA.md`, `pr_body_blazetv.md` | "The full revenue-first launch infrastructure", with working payment links and a guarded cash-out. Both of those server files crashed as soon as they loaded. |

### Written for a lawyer, a payment company or a regulator

| File | What it says that isn't true |
|---|---|
| `COUNSEL_EMAIL_COMPLETE.md` | "All 23 API endpoints tested and responsive", "Analytics dashboard live", creator verification and moderation "LIVE". None of it was. |
| `COUNSEL_EMAIL_TEMPLATE.md` | "Live on staging", proof stored on a blockchain, every payment recorded in a log that can't be changed. There was no staging site, no blockchain record and no payment. |
| `COUNSEL_NOTIFICATION.txt` | Stripe and PayPal payment checks, password hashing, rate limits and audit trails, all "ready for production". There was no code for them. |
| `COUNSEL_APPROVAL_CHECKLIST.md` | Asks a lawyer to confirm features and security that didn't exist, and has "APPROVED" already written in the reply. |
| `COUNSEL_APPROVAL_EMAIL.txt` | A ready-made approval for the lawyer to send back. It never asks the real question: whether the contests are legal. |
| `POST_APPROVAL_DEPLOYMENT.txt` | Tells the reader to switch real money on once the lawyer says yes. There was no payment system to switch on. |
| `REGULATOR_PACK.md` | "Verifiable evidence" of fair scoring. A made-up score of 999,999,999 passed the same check. |
| `EVIDENCE_ARCHIVAL.md`, `PROOFS_README.md`, `ANTIGRAVITY_INTEGRATION.md` | Treat the score "proofs" as evidence of fair play. They only show that a file didn't change after it was saved. The adapter file they need was never written. |
| `CONTRACT_DEPLOY_PLAYBOOK.md` | How to deploy a blockchain contract. There was no contract. |
| `blazetv_evidence_20260116_144447.zip` | Lists 7 finished features and 23 endpoints. The report inside also says "Backend files: 0/6 present" and "Frontend components: 0/3 present". |

### Launch plans and messages

| File | What it says that isn't true |
|---|---|
| `LAUNCH_COMMUNICATIONS.md` | Tells the public that creators get instant verification and real-time earnings. Neither existed. |
| `LAUNCH_CHECKLIST.md`, `PRODUCTION_DEPLOYMENT_RUNBOOK.md` | Steps that call services, tests and tables that didn't exist, and that take real money as given. |
| `STAGING_DEPLOYMENT_RUNBOOK.md`, `STAGING_DEPLOYMENT_CHECKLIST.txt`, `STAGING_QUICK_START.md` | Use a script that printed "COMPLETE" even when the database, the download and the build had all failed. |
| `PRODUCTION_MONITORING_CHECKLIST.md`, `POST_DEPLOY_RETRO.md` | Follow-up steps for a launch that never happened. |
| `NETLIFY_ONE_CLICK.md` | A one-click button that could not work: the code didn't build, and Netlify can't run this server. |
| `FIREBASE_DEBUGGING_GUIDE.md`, `GITHUB_ISSUES_CHECKLIST.md`, `walkthrough.md` | Advise opening up the database rules. Those rules let any signed-in person change anyone's videos, scores and payment links. |
| `backend/*.md` | Call the automatic "evidence" and letter-writing workflow "production-ready". Its file still had unfinished merge marks in it and could not run. |

### Old pitch files

| File | What it says that isn't true |
|---|---|
| `INVESTOR_ONE_PAGER.md` | Describes an AI studio, a blockchain engine and a "Soul Mirror" as the company's technology. None was in the code. The $5M in credits and the 45% return rate are hopes with nothing behind them. |
| `launch/INVESTOR_ONE_PAGER.md` | "Merkle-proofed scoring", income from entry fees. The proofs didn't stop cheating, and BlazeTV doesn't charge to enter. |
| `CROWDFUND_CAMPAIGN.md` | Sells Skill Credits "worth 2x" and NFT profiles. Neither exists, and selling credits for contests may break gambling law and crowdfunding rules. |
| `ARTIST_OUTREACH.md` | Offers artists NFT royalties, a voice beat maker and "thousands of competitive gamers". None of that existed. |
| `launch/ARTIST_OUTREACH_PACK.md` | Offers a "paid feature spot" at an event that was never set up. |
| `launch/SPONSOR_PROPOSAL.md` | Sells ad spots to a "high-engagement audience". There was no audience and no ad system. |

## Scripts that were deleted

These are gone from the code. They can still be found in the project's git history.

| Script | Why it went |
|---|---|
| `scripts/staging_execute.sh` | Printed "STAGING DEPLOYMENT COMPLETE" when every step had failed. |
| `DEPLOY_BLAZETV_STAGING.sh` | Printed "COMPLETE" after database errors it never checked, and its sample "video" was an empty file. |
| `scripts/generate_proofs.js` | Made a "valid" proof for any score, even an invented one. |
| `scripts/verify_score_client.js` | Checked those proofs, so it said yes to invented scores. |
| `scripts/antigravity-ci-harness.js`, `.cjs` | Made its "proof" numbers at random. |
| `scripts/extract_roots.py`, and its copy in `backend/` | Pulled those random numbers out for letters to a lawyer. |
| `scripts/generate_counsel_email.py`, and its copy in `backend/` | Wrote letters to a lawyer from the false evidence. |
| `scripts/validate_staging_attestation.sh` | Typed in a pretend database table and used it as evidence. |
| `scripts/local_validation.sh` | Built the evidence zip and wrote "code validation complete" with every code file missing. |
| `scripts/validate_evidence_bundle.sh`, `validate_evidence_locally.sh` | Checked that evidence zip, which described things that didn't exist. |
| `scripts/ingest_adaptive_hls.sh` | "Converted" a video by making an empty file. |
| `scripts/ingest_public_domain.sh` | Loaded other people's archive films. BlazeTV shows only what artists upload themselves. |
| `scripts/verify_youtube_ownership.sh` | Checked YouTube channels for a verified badge that is no longer part of BlazeTV. |
| `scripts/monitoring_alerts.js` | An empty file that a scheduled job ran every 30 minutes. |
| `.github/workflows/anchor-monitor.yml`, `auto-validate-and-upload.yml`, `score-attestation.yml`, the old `ci.yml` | Two could not be read at all. The others needed files that didn't exist, or "proved" a made-up score. The new checks are in `.github/workflows/ci.yml`. |
