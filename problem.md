Question
Start: 2/1/2026, 11:00:00 AM

End: 2/1/2026, 1:00:00 PM

Real-Time Data Aggregation Service
Time: 30 minutes for thinking about the problem statement from a product lens/perspective and writing down the approach in a google doc (without ai) + 60 minutes to implement in code (AI tools are encouraged in this step and output code must be runnable) + 30 minutes for project submission (this step will take its own time so keep aside time for this from the start itself, manage your time accordingly)

Context
You're a developer at a fintech startup that offers a currency exchange rate tracker used by travelers, freelancers, and small businesses to monitor forex rates.

The Business Model
Free tier: Users can view exchange rates, but data comes from public APIs that are rate-limited, occasionally stale, and sometimes go down.

Paid tier ($9/month): Real-time rates from a premium API, guaranteed uptime, historical data.

The Problem
Your free tier experience is hurting conversions. Users see "Unable to fetch rates" errors, or they notice rates are 30-60 minutes behind what Google shows. They lose trust and leave before ever considering paid.

Current Metrics
Free users: 10000

Paid users: 200

Free -> Paid conversion: 2% (industry benchmark: 5%)

Support tickets (wrong rates/service down): 40/week

PM's Hypothesis
If free users consistently see reliable, reasonably fresh data, conversion will improve. They don't need real-time, they need to trust what they see.

Budget
Finance has approved up to $5/day for premium API calls to support free users if you can justify the spend strategically (e.g., for high-intent users, critical moments). This is roughly 5,000 premium calls at $0.001/call.

Constraints
Free users: Public APIs only (you'll need to find suitable ones)

Paid users: Assume a reliable premium API exists (no need to implement)

Stack: Node.js or Python (FastAPI) backend, React frontend

Your Task
Build and ship a working service in 60 minutes.

Requirements
Backend: Single endpoint that returns exchange rates

Frontend: Simple UI that displays rates and indicates data freshness

Real APIs: Must call actual public APIs (no mocking)

Graceful failures: Service shouldn't crash when an API is down

Beyond this, you decide what matters most. You don't have time to do everything.

Deliverables
Submit a GitHub repo or zip containing:

/

├── decisions.md # Your decisions and reasoning

├── backend/ # Node.js or FastAPI

├── frontend/ # React

└── README.md # How to run it

decisions.md
Document the decisions you made, not questions you'd ask:

• Which APIs did you choose and why?

• What's your fallback strategy when an API fails?

• How do you handle conflicting data from different sources?

• What does the user see when things fail or data is stale?

• Did you do anything to improve the staleness of data? If so, what?

• What did you cut to ship in 60 minutes?

• What would you add with more time?

• Any other thoughts you had while building this out.

Evaluation Criteria
Works: Deployed online, hits real APIs, displays rates
Decisions: Clear reasoning, explicit tradeoffs, no "it depends"
Prioritization: Made hard cuts to ship working code in time
User thinking: Considered degraded states and what user actually sees
Code quality: Readable, modular, appropriate for timeframe
Note: This is a practical assessment of your ability to rapidly build AI-powered applications using modern development tools and practices. We're interested in both your technical skills and how you leverage AI assistance in development.

Add your initial thought process in the README file.

Submit here: https://forms.gle/ER387znmXfN4MvzdA

All the best. You got this!
