# What only you can do

In order. The first three protect people today, so do them now, even if you do nothing else this month. Costs are rough and were looked up on 28 December 2026.

## 1. Replace the Spotify secret

**Why:** the Spotify client secret was saved in a file called `.env` in this public repository. Anyone can read it and use it as if they were you. The file is gone from the new code, but **deleting it does not remove it from the project's public history**. The only fix is to make the old secret useless.

**How:** sign in to the [Spotify developer dashboard](https://developer.spotify.com/dashboard), open the app, and rotate the client secret. BlazeTV no longer uses Spotify, so you can also delete the Spotify app. Never paste the new secret into the code or a chat.

**Time:** 5 minutes. **Cost:** nothing.

## 2. Close the live database

**Why:** the old Firebase database may still have its old rules. On a test copy, those rules let any signed-in person change other people's videos, scores and payment links, and let anyone read people's email addresses. The old rules let 11 of 12 test attacks through. The new ones let none through.

**How:** in this folder, on your own computer:

```
npx firebase-tools@15 login
npx firebase-tools@15 projects:list
npx firebase-tools@15 deploy --only firestore:rules --project dj-blaze-mix-master-6288e
```

(If you have the Firebase tool installed, that is `firebase deploy --only firestore:rules`.) Then open the Firebase console, go to Firestore, then Rules, and check that the last lines no longer say `match /{document=**}`. The code gives two slightly different names for the project. If `projects:list` shows `dj-blaze-mix-master` and not `dj-blaze-mix-master-6288e`, use the name it shows. While you are there, look at Storage and Realtime Database: if they are switched on, their rules need closing too. Those rules are not in this repository, so nobody has checked them.

The old demo site may lose anything that relied on open access. That is the point.

**Time:** 15 minutes. **Cost:** nothing.

## 3. Take the false promises off the old site

**Why:** when it was last looked at, on 24 December 2026, `dj-blaze-mix-master.web.app` told the public "Enter the Arena. Win Cash", named a real artist as earning money, showed a made-up crypto wallet, and had "Buy now" buttons for NFTs. No cash can be won and nothing is for sale. That can mislead people, and the artist never agreed to it as far as the code shows.

**How:** the quickest way is to switch the old site off: `npx firebase-tools@15 hosting:disable --site dj-blaze-mix-master --project dj-blaze-mix-master-6288e`. If you want to keep it, remove those four things and put "Demo: nothing here is real" at the top of every page. The old GitHub Pages site still shows a Spotify login: turn it off under the repository's Settings, then Pages.

**Time:** 10 minutes to switch off. **Cost:** nothing.

## 4. Tell anyone who got the old documents

**Why:** the old status reports and lawyer letters said things that weren't true. They are now in [docs/withdrawn](withdrawn/README.md). If you sent any of them to a lawyer, a payment company, a backer or an artist, write to say they are withdrawn.

**Time:** 30 minutes. **Cost:** nothing.

## 5. Choose where BlazeTV runs

**Why:** it needs a server that stays on, a disk for videos and a Postgres database. Free website hosts can't do that.

**How:** the easy choice is Render, with the button in the [README](../README.md#put-it-online). `render.yaml` sets it all up. It was written from Render's public documentation and has not been run there yet, so allow time for a hiccup. Any Linux server with Docker works too.

**Time:** about an hour. **Cost:** about $36 a month at Render to start: server $25, 20 GB disk $5, small database about $6. Check [their prices](https://render.com/pricing) first. More videos need a bigger disk, at about $0.25 per GB a month. Your own web address is about $15 a year more.

After the first deploy, sign up on the site, make yourself the admin (see the README), and do one backup.

## 6. Set up email

**Why:** without it, people who forget their password can't get back in by themselves. You would have to make each reset link by hand in the admin area. Email also tells you when a contest is over and waits for you to check the winners.

**How:** open an account with an email sending service such as Resend or Brevo, prove you own your web address, and put their settings in `SMTP_URL` and `MAIL_FROM`. Put an address you read in `CONTACT_EMAIL`.

**Time:** an hour. **Cost:** free for up to about 300 emails a day at Brevo, or 100 a day at Resend. Check their current plans.

## 7. Register for copyright complaints

**Why:** people will upload music. In the US, a site that names a copyright agent with the Copyright Office, and answers complaints, gets legal protection for what its users post. Without it you could be blamed.

**How:** register at [dmca.copyright.gov](https://dmca.copyright.gov). Put the same name and address on the Terms page. It is public, so think about using a business address. It runs out after 3 years unless you renew.

**Time:** 30 minutes. **Cost:** $6 each time you register or renew.

## 8. Get a lawyer's yes

**Why:** three things need a real lawyer: the contest rules, the terms, and the privacy page. The words on the site now are plain-English drafts. Prizes stay switched off (`ARENA_PRIZES_APPROVED=false`) until the lawyer says yes in writing.

**What to ask:** "Are free-to-enter music contests with sponsor-paid prizes legal in every place we let people enter? Which places must we leave out? Do we have to register or post a bond? What must the rules say? What do we owe players aged 13 to 17?"

**What to send:** the live site's three draft pages, and the note to the lawyer that sits at the top of each file (look for `FOR THE LAWYER`). The answers marked "you" have to come from you first.

| Page | File | Still missing |
|---|---|---|
| Rules, at `/rules` | `src/pages/Rules.jsx` | Who runs the contest (you), which places may enter, how old a winner must be, how winners are told, tax, and the wording on odds or a "skill contest" |
| Terms, at `/terms` | `src/pages/Terms.jsx` | The legal name and address of whoever runs BlazeTV (you), which state's or country's law applies, the wording on who is to blame if something goes wrong, and the copyright agent from step 7 |
| Privacy, at `/privacy` | `src/pages/Privacy.jsx` | The hosting and email companies you chose in steps 5 and 6 and where they keep data (you), any logs their servers make, how long reports are kept, and the wording on people's rights where they live |

Show the lawyer one rule in particular: before a prize is given, we may ask a top player to play a round live or on film. It is on the Rules page and in the standard contest rules (`server/lib/contestrules.js`). Ask: "Is this rule fair as it is written? What may we do if a player says no? How do we handle a film of someone aged 13 to 17, and how long may we keep it?"

When the lawyer's words come back, put them in those three files and take the notes out.

Send `docs/ARCHITECTURE.md` too. Do not send anything from `docs/withdrawn`.

**Time:** 2 to 4 weeks. **Cost:** roughly $1,000 to $3,500 for contest rules, and $2,000 to $5,000 for terms and privacy on a site where people upload things. Ask for a fixed price.

## 9. Find the first 10 artists

**Why:** this is the part no code can do, and the whole pitch rests on it. Ten artists who bring fans tell a backer more than any page can.

**How:** write to artists one by one, using [the invitation](pitch/artist-invite.md). Ask only for music they own. Sit with the first few while they upload, on their own phones, and write down every place they get stuck.

**Time:** 2 to 6 weeks. **Cost:** your time.

## 10. Then raise money

- Watch the public numbers page for 90 days. Real numbers are what a backer can trust.
- Fill the pitch from the live site: `npm run check:pitch -- --fill https://your-site`. It refuses to run if any sentence has lost its proof, or if "the first 10 artists" is out of date because you already have 10.
- **Kickstarter:** its rules turn down projects with "little to no human thought or human involvement", and you must say on the page how AI was used. Most of this code was written with an AI coding assistant, so write the "Who I am" part yourself: which ideas and decisions were yours, and what you will do with the money. It could still say no. Read [the current rules](https://www.kickstarter.com/rules) before you start; they were only checked through search results here. Kickstarter also doesn't let you offer shares or a cut of the money.
- **Investors:** taking money for shares has its own legal rules. Ask the lawyer in step 8 before you accept any.
