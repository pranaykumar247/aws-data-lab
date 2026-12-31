<img src="web/icon.svg" alt="" width="72">

# Data Pipeline Lab by StackNeev

Real pipelines break. Learn to fix them.

A small AWS data pipeline that runs completely on your laptop, for students who want to learn data engineering by watching it work. You don't need an AWS account, a credit card or Docker.

![A good file and then a bad file moving through the pipeline](docs/pipeline.gif)

**[Try it in your browser](https://pranaykumar247.github.io/aws-data-lab/web/)**, or run the full lab on your laptop with the steps below. The browser version also has:

- **Fix the broken pipeline:** three real problems, with the code that causes them
- **Workflows:** seven Step Functions patterns that you can run and break
- **Glue:** seven common jobs, with data before and after
- **Athena:** six SQL questions, and what makes a query cheap or expensive

To run the full lab without installing anything, open it in GitHub Codespaces. You need a free GitHub account.

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/pranaykumar247/aws-data-lab?quickstart=1)

The first start takes a few minutes. The lab then opens in a new tab. If it doesn't, open the **Ports** tab and click the globe next to port 8000. When you finish, stop your codespace at [github.com/codespaces](https://github.com/codespaces), because free hours are limited each month.

## Start the lab

You need [Git](https://git-scm.com/downloads) and [uv](https://docs.astral.sh/uv/), which installs Python and everything else for you.

**1. Install uv.**

Windows (PowerShell):

```powershell
powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
```

Mac or Linux:

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
```

Close the terminal and open a new one.

**2. Get the lab and start it.**

```
git clone https://github.com/pranaykumar247/aws-data-lab.git
cd aws-data-lab
uv run lab.py start
```

**3. Open http://localhost:8000** and click **Send a good file**.

Keep that window open while you use the lab. Press Ctrl+C to stop it. The lab forgets its data when it stops, so every start is a clean start.

## The four missions

In each mission you change one real part of the pipeline, and the lab checks your result. Open a second terminal in the same folder for the commands.

| Mission | What you do | Check it |
|---|---|---|
| [1. S3](lessons/1-s3.md) | Upload your own orders file | `uv run lab.py check 1` |
| [2. Lambda](lessons/2-lambda.md) | Reject files with negative amounts | `uv run lab.py check 2` |
| [3. Glue](lessons/3-glue.md) | Make the city names consistent | `uv run lab.py check 3` |
| [4. Athena](lessons/4-athena.md) | Find which city sells the most | `uv run lab.py check 4` |

## How it works

```mermaid
flowchart LR
    A[Orders file] --> B[S3 raw/]
    B --> R[EventBridge rule]
    R --> C[Lambda: start pipeline]
    C --> D[Lambda: validate]
    D --> E{Valid?}
    E -- yes --> F[Glue: clean]
    E -- no --> H[SNS: rejected, with the reason]
    F -- worked --> G[S3 curated/]
    F -- failed --> H
    G --> I[SNS: loaded]
    G --> J[Athena: SQL]
```

Step Functions runs the steps from validate to the SNS message, and decides which path each file takes.

| Folder | What's inside |
|---|---|
| `lambdas/`, `glue/` | The code you change in the missions |
| `lessons/` | One short lesson for each mission |
| `practice/` | Small scripts for trying one step at a time |
| `core/` | The code that runs the lab |

## Local vs real AWS

The lab teaches how the services fit together. Some things work differently on real AWS:

| Topic | In this lab | On real AWS |
|---|---|---|
| Permissions | A placeholder role that is never tested | Each service needs an IAM role that allows its work |
| Cost | Free | Most services charge by use |
| Glue | Plain Python on small files | Often Spark on large data, with a start-up wait |
| Messages | Arrive in a local queue | Can go to email, chat or other systems |
| Storage | Gone when the lab stops | Kept until you delete it |

## Why I built it this way

- **No Docker.** Setup is where many beginners give up. The lab uses [MiniStack](https://pypi.org/project/ministack/) to run the AWS services as normal Python programs, so one command starts everything.
- **Small files.** You can open the data and check every row yourself, which makes mistakes like `Delhi` and `DELHI` easy to see.
- **Checks that test results.** The missions look at what your pipeline produces, not at how you wrote it. Any correct solution passes.

## If something goes wrong

| You see | Try |
|---|---|
| `uv` is not recognized | Close the terminal and open a new one |
| `The lab isn't running` | Run `uv run lab.py start` in another window |
| Your change has no effect | Run `uv run lab.py deploy` |
| Uploading the same file again does nothing | Use a new file name, or restart the lab |

This is a learning project. It is not affiliated with or endorsed by Amazon Web Services.
