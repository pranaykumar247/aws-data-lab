# Lesson 2: Lambda, the quick check

**The idea.** A Lambda is one small function that runs only when something calls it. Think of a guard who checks your ticket before you enter. Our Lambda checks every file before the heavy work starts, so a bad file is stopped early.

**See it.** Click **Send a bad file** on http://localhost:8000. Open **See the data** on the Validate row and find `problems`. It says the `amount` column is missing. The Glue row stays on "waiting", because the file was stopped before it got there.

**Your mission.** Some files have orders with a negative amount, and the lab accepts them today. Open `lambdas/validate.py` and reject any file with an amount below zero. Then put your change into the lab and check it:

```
uv run lab.py deploy
uv run lab.py check 2
```

If you skip `deploy`, the lab keeps using the old code.

**Stuck?**

1. Everything in a CSV is text, so `"-100"` must become a number before you compare it with zero.
2. The bad file has no `amount` column. Add an `else:` to `if missing:`, so your check runs only when the column is there.

**On real AWS.** A Lambda can run for at most 15 minutes, so heavy work goes to a service like Glue.
