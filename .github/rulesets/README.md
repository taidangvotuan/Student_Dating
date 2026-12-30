# Require CI on main

[main.json](main.json) is a proposed GitHub branch ruleset for `taidangvotuan/Student_Dating`. Checking in the file does not activate it. A repository administrator or a user with [permission to edit repository rules](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets) can apply it.

First check the [repository rulesets](https://github.com/taidangvotuan/Student_Dating/settings/rules) for an existing policy. If none covers this branch, run the following once from the repository root on the branch containing the file.

```sh
gh api --method POST repos/taidangvotuan/Student_Dating/rulesets --input .github/rulesets/main.json
gh api repos/taidangvotuan/Student_Dating/rules/branches/main --jq '.[].type'
```

Verify that the active policy includes `pull_request`, `required_status_checks`, `deletion` and `non_fast_forward`. On an open PR, check that GitHub requires an up-to-date base and all four checks from [the CI workflow](../workflows/backend-ci.yml) before merging.

- Backend quality
- Frontend quality
- Fresh Supabase migrations and SQL tests
- Pilot E2E with disposable services

The ruleset requires a pull request and leaves approval count at zero. It blocks deletion and force pushes to `main`. Keep these check names aligned with the workflow. Image publication runs only after a qualifying push and cannot be a required PR check.
