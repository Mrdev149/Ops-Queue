# Ops Queue
This is a request triage and assignment application built as an assignment.Time taken to built this was aprox 4.5 hours

## Data model
 Postgres is used for the assignment which runs locally using docker.
-there are two models agent and request
- An agent has an ID, name, skills, and a work capacity.
- A request has an ID, title, priority, creation time, required skill, and effort. It may also have an assigned agent or a reason it could not be assigned.

## Assignment

The app handles unassigned requests in priority order (1 is highest), 
then by creation time and ID. It picks an agent with the right skill and enough capacity. 
When more than one agent can take the request, 
it picks the one with the most capacity left.
ties go to the lower agent ID. 
Existing assignments are kept. 
Requests that cannot be assigned show `no_matching_skill` or `no_capacity`.

## Run locally

You need Node.js, npm, and Docker Desktop.

Install the packages and start the database:

```powershell
npm ci
docker compose up -d
```

Create `.env.local` in the project folder and add:

```dotenv
DATABASE_URL=postgres://user:12345678@localhost:5432/ops_queue
```

Start the app:

```powershell
npm run dev
```

Open http://localhost:3000 in your browser. The tables and starter data are added the first time the app connects to the database. Run `docker compose down` to stop PostgreSQL.

## Screenshot

![Ops Queue](screenshots/ops-queue.png)
