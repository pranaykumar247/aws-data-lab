# Lesson 4: Athena, asking questions with SQL

**The idea.** Athena runs SQL directly on the files in S3. You don't load the data into a database first. The table only describes which columns the files have and where they are, like the index of a book.

**See it.** Click **Send a good file** on http://localhost:8000. When it finishes, look at a few orders:

```
uv run -m core.query "SELECT city, item, amount FROM orders LIMIT 5"
```

**Your mission.** Which city sells the most? Create `answers/top_city.sql` with a query that returns each city and its total amount, highest first. See your result, then check it:

```
uv run -m core.query "$(cat answers/top_city.sql)"
uv run lab.py check 4
```

You don't need `deploy` this time, because the query isn't part of the pipeline.

**Stuck?**

1. You need one row per city, so use `GROUP BY`. Which function adds up a column?
2. `ORDER BY` sorts from lowest to highest unless you tell it otherwise.

Do you still see `Delhi` and `DELHI` in separate rows? Then the totals are wrong, even though your SQL is right. Lesson 3 is where that gets fixed.

**On real AWS.** You usually pay for the amount of data each query reads.
