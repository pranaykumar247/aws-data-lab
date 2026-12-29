# Lesson 3: Glue, the cleaning step

**The idea.** Glue does the heavier work: it reads the raw file, cleans it and writes a new file. It's like washing vegetables before cooking. The raw file is never changed. If the job runs twice, it replaces the same clean file, so you don't get duplicate orders.

**See it.** Click **Send a good file** on http://localhost:8000 and wait for the Clean row to turn green. Then count the orders in each city:

```
uv run -m core.query "SELECT city, COUNT(*) AS orders FROM orders GROUP BY city"
```

Some cities appear more than once, so their counts are wrong. Nothing shows an error.

**Your mission.** Open `glue/clean_orders.py` and make the city names consistent. Only `Pune`, `Delhi`, `Bhubaneswar` and `Hyderabad` should be left. Then run:

```
uv run lab.py deploy
uv run lab.py check 3
```

Files cleaned before your change keep the old names. The check looks only at a new one.

**Stuck?**

1. Look closely at the names in the output above. Capital letters are one problem. What is the other?
2. Change `row["city"]` just before the row is added to `clean`. Python has text methods for removing spaces and fixing capital letters.

**On real AWS.** Many Glue jobs use Spark, which shares the work between several machines when the data is large.
