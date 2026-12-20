# Champ P3 processing service

The senior team's Python service accepts image sets, starts processing jobs and returns review artifacts. The [web demo](../README.md) works independently. For portfolio review, no Python setup is needed.

## Test the API without loading models

From this directory on macOS or Linux, use Python 3.12.

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-api.txt
python -m unittest discover -s tests -v
python -m uvicorn service.app:app --host 127.0.0.1 --port 8000
```

Open <http://127.0.0.1:8000/health> to check availability. Stop the process with Ctrl+C. The tests use temporary synthetic fixtures and replace the stage runner. The running service does **not** replace it. Do not submit jobs to an API-only installation. A healthy response only confirms that the HTTP service is running.

## Full research setup

Use a separate Python environment and the processing team's approved hardware, model access and calibration protocol. Install the research dependencies from this directory with `python -m pip install -r requirements.txt`. This setup can require large downloads and substantial memory. The supplied [configuration](pipeline/config.py) selects the gated VGGT commercial checkpoint. Obtain authorized access before running. Never commit access tokens. See [VGGT license](vggt/LICENSE.txt) and the respective model terms.

Start the service using the same Uvicorn command in the research environment. From the repository root in another terminal, after installing frontend dependencies, run

```sh
cd frontend
VITE_COMPUTE_URL=http://127.0.0.1:8000 npm run dev -- --host 127.0.0.1
```

Restart the frontend with an empty VITE_COMPUTE_URL to return to simulation. VITE_API_URL is reserved for future application data integration.

## Processing flow

1. POST /jobs accepts 6–12 images up to 25 MiB each. Stage 0 checks framing.
2. GET /jobs/{job_id} reports progress. Review the reference and accepted frames before continuing.
3. POST /jobs/{job_id}/run starts calibration and reconstruction without cutting the subject. The reviewer checks the proposed planes.
4. POST /jobs/{job_id}/recut reruns stages 5–7 with the selected planes. GET /jobs/{job_id}/files/{path} serves artifacts.

The service has no authentication. Keep it on loopback. Synthetic inputs and outputs are written to work/ and may persist after shutdown. Do not expose the service to the internet or use real patient data. Do not interpret a returned mesh as a validated measurement.

## Source map

- [HTTP routes](service/app.py) and [job lifecycle](service/jobs.py)
- [Stage runner](stagerun.py) and [processing stages](pipeline/stages/)
- [API contract tests](tests/test_service.py)

Historical capture notes, example datasets and the separate research website are omitted from this portfolio edition.
