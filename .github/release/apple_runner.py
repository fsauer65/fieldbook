"""Only waive a hosted runner acquisition timeout, never a failed test."""
import json
import os
import subprocess

NAME = 'Apple silicon (mac-arm64, arm64)'
GATE = 'Apple silicon result'
TIMEOUT = 'The job was not acquired by Runner of type hosted even after multiple attempts'


def check_apple(jobs, repo, api):
    matches = [job for job in jobs if job['name'] == NAME]
    if len(matches) != 1:
        raise ValueError('Expected exactly one Apple silicon job')
    job = matches[0]
    steps = job.get('steps', [])
    if (job['conclusion'] == 'success' and
            any(s['name'] == 'Confirm Apple silicon tests passed' and s['conclusion'] == 'success'
                for s in steps) and
            all(s['conclusion'] in ('success', 'skipped') for s in steps)):
        return True
    if (job['conclusion'] in ('cancelled', 'timed_out') and job.get('runner_id') == 0
            and not job.get('runner_name') and job.get('steps') == []):
        annotations = api(f"repos/{repo}/check-runs/{job['id']}/annotations")
        if any(a['message'] == TIMEOUT for a in annotations):
            print('::warning::GitHub could not allocate an Apple silicon runner. Native ARM Mac checks were skipped.')
            return False
    raise ValueError('Apple silicon checks failed or did not finish')


if __name__ == '__main__':
    def api(path):
        return json.loads(subprocess.check_output(['gh','api',path]))
    repo = os.environ['GITHUB_REPOSITORY']
    jobs = api(f"repos/{repo}/actions/runs/{os.environ['GITHUB_RUN_ID']}/jobs?per_page=100")['jobs']
    check_apple(jobs, repo, api)
