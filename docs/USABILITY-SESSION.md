# Usability session: the six common tasks

A 30-minute session for SGA to run with three to five senators before launch. It checks the spec's promise that "a senator should be able to perform common tasks immediately" and that a routine update takes about 30 seconds. Run it once per senator (one at a time), then bring the notes back so the fixes can be planned.

The automated check already passes: Playwright times each task from the Home dashboard, on a laptop and on a 375px phone, and fails if any takes 30 seconds or more (`e2e/usability-timing.spec.ts`). That measures the software. This session measures the people: where they look, what they read, what they type and where they hesitate.

## Who and what you need

| Role        | Job                                                                                                                                                                  |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Facilitator | Reads the script, gives each task, stays quiet while the senator works.                                                                                              |
| Note-taker  | Times each task with a stopwatch and fills in the note sheet below. Can be the facilitator if needed.                                                                |
| Senator     | Three to five people who have **not** used the platform before. Mix class, school (KSAS, WSE) and RSO senators, and at least one person who will mostly use a phone. |

- A copy of the platform loaded with the demo data. Ask whoever runs the platform for it. Never use the live site: the session creates records.
- One demo Senator account per participant, so two people are never signed in as the same person: `seed.senator.class@demo.sga.test` (Tessa Lindqvist), `seed.senator.ksas@demo.sga.test` (Marcus Bell), `seed.senator.rso@demo.sga.test` (Yuki Tanaka). Sign the participant in before they sit down and leave them on the **Home Dashboard**.
- A laptop, and a phone for at least one participant (any phone browser).
- A stopwatch and a printed copy of the note sheet for each participant.

## Script (30 minutes)

### 1. Welcome (3 minutes)

Read this out:

> Thank you for helping. We're testing the platform, not you. If something is hard, that's the platform's fault and exactly what we need to find. Please think out loud: say what you're looking for and what you expect to happen. I can't help you during a task, but you can stop any task at any time. It takes about half an hour.

### 2. Look around (2 minutes)

> This is the SGA Platform, where SGA will keep its initiatives, communications, contacts and follow-ups. Take a minute to look at this first page and tell me what you think it's for. Don't click anything yet.

Note what they notice first and anything they misread.

### 3. The six tasks (20 minutes, about 3 minutes each)

Give each task in the words below, on a card or read aloud, in this order. Start the stopwatch when you finish reading and stop it when the platform confirms the save (a message such as "Logged COM-0142" or "Update posted", or the new initiative's page opening). Between tasks, ask the senator to go back to **Home Dashboard**.

Don't say the button names. If someone is stuck for 90 seconds, say "Let's move on", note **did not finish**, and go to the next task.

| #   | Task as read to the senator                                                                                                                                    | Done when                                              |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| 1   | "You emailed Dev Holm in Dining Services yesterday asking whether the dining halls can stay open later during finals. Record that you sent that email."        | A communication is saved with Dev Holm as the contact. |
| 2   | "You just met with Elena Quarles from Campus Safety and Security. She agreed to look at extra lighting near the library. Record what came out of the meeting." | A communication is saved with the channel Meeting.     |
| 3   | "Pick one of the initiatives you lead. Let everyone know where it stands this week: you've sent the proposal and are waiting for an answer."                   | An update is posted on one of their initiatives.       |
| 4   | "Make a note for yourself to send the revised proposal by next Friday, so it shows up in your follow-ups."                                                     | A follow-up is saved with them as the owner.           |
| 5   | "You want to start a new initiative: a late-night shuttle during finals week, done by the end of the term. Create it."                                         | The new initiative's page opens.                       |
| 6   | "Your proposal is in a shared Google Doc. Attach its link to the initiative you just created." Give them the link `https://example.edu/proposal`.              | The link shows under Documents on that initiative.     |

### 4. Wrap-up questions (5 minutes)

Ask these in order and write down the answers in their words:

1. Which task was the hardest? What made it hard?
2. Was anything named in a way you didn't expect? (Listen for terms like follow-up, next action, communication, outcome.)
3. When you post an update or look at an initiative's activity, the platform shows oldest first, like a story from the beginning, with a "Jump to latest" link. Does that match what you expected, or would you want the newest on top?
4. Would you use this on your phone? For which of these tasks?
5. On a scale of 1 (very hard) to 5 (very easy), how easy was it overall?

Thank them, and sign the demo account out.

## Note sheet (one per senator)

Senator: ____________ Device: laptop / phone Date: ____________ (write it as November 6, 2026)

| #   | Task                      | Time (seconds) | Finished? (yes / with help / no) | How they started (New button, My Work, the page itself, a shortcut) | Hesitations, wrong turns, words they didn't understand |
| --- | ------------------------- | -------------- | -------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| 1   | Log a communication       |                |                                  |                                                                     |                                                        |
| 2   | Record a meeting outcome  |                |                                  |                                                                     |                                                        |
| 3   | Update an initiative      |                |                                  |                                                                     |                                                        |
| 4   | Add a follow-up           |                |                                  |                                                                     |                                                        |
| 5   | Create a new initiative   |                |                                  |                                                                     |                                                        |
| 6   | Upload or link a document |                |                                  |                                                                     |                                                        |

Wrap-up answers:

1. Hardest task and why:
2. Unexpected names:
3. Oldest-first order matches expectation, or wanted newest first:
4. Phone use:
5. Ease (1 to 5):

## What to watch for

- **Time over 30 seconds** on tasks 1 to 4. Those are the routine ones the spec times. Tasks 5 and 6 can take longer; note anything over a minute.
- **Where they start.** Do they find **New** in the top bar (or the **+** in the phone's bottom bar), the **Log your work** buttons on **My Work**, or go to the record first? Nobody has to use the keyboard shortcuts; note it if anyone does.
- **The contact and initiative search.** Do they type into **Who did you contact?** and **Initiative**, or look for a list to scroll?
- **The defaults.** In task 1, do they notice that the channel is already Email and the status already Awaiting response? Do they change the date when it was "yesterday", and can they find **Change**?
- **Add details.** Does anyone open **Add details** looking for something? What were they looking for?
- **Follow-up wording.** In task 4, do they look for "task", "reminder" or "follow-up"?
- **Confirmation.** After saving, do they see the message at the bottom of the screen, and do they know where the record went?
- **Phone.** Does the form fill the screen, can they reach the save button, does the keyboard cover anything?
- **Reading.** Note every word or label someone reads aloud and doesn't understand.

## After the sessions

Put the note sheets side by side and list, for each task: the median time, how many finished without help, and every problem seen by two or more senators. Send that list to whoever maintains the platform. A problem one person hit is worth noting; a problem two or more people hit is a fix.

## Timeline order

SGA decided (2026-11-06) that initiative and communication timelines run oldest first, as the spec describes. Wrap-up question 3 checks that senators find this natural; each long timeline has a "Jump to latest" link. Report any senator who looks for the newest entry at the top.
