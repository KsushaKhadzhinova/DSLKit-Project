# Real devices in the cloud (instruction for the owner)

Playwright emulates devices; real iOS and Android versions need a device cloud. Nothing is connected: registration and keys are yours. Keys never go into files or chat; add them only as repository secrets.

## Options with a free trial or open source plan

| Service      | Free option                                    | Playwright                                             |
| ------------ | ---------------------------------------------- | ------------------------------------------------------ |
| BrowserStack | Free trial; free plan for open source projects | SDK `browserstack-node-sdk`, config `browserstack.yml` |
| LambdaTest   | Free plan with limited minutes                 | CDP endpoint `wss://cdp.lambdatest.com/playwright`     |
| Sauce Labs   | Free trial; open source plan                   | `saucectl` with `.sauce/config.yml`                    |

## Steps (BrowserStack as the example)

1. Register at the service and copy the user name and access key from the account page.
2. In GitHub: Settings, Secrets and variables, Actions, add `BROWSERSTACK_USERNAME` and `BROWSERSTACK_ACCESS_KEY`.
3. Tell the agent that the secrets exist. The agent then adds a job to `device-matrix.yml` that runs only on `workflow_dispatch` or monthly, reads the secrets as `env`, and runs the same specs from `testing-course/e2e-pw/matrix/` on the devices below.
4. Free minutes are limited: keep the run monthly, not per pull request.

Suggested real devices: iPhone 12 (iOS 15), iPhone 14 (iOS 16), iPhone 15 (iOS 17), Samsung Galaxy S8 (Android 9, old WebView), Galaxy S23, Pixel 7, iPad 9th gen, Galaxy Fold, Safari 15 and 16 on macOS, Edge and Chrome ESR on Windows.

Example of the file the agent would add after step 2 (no keys inside):

```yaml
# browserstack.yml (keys come from the environment)
userName: ${BROWSERSTACK_USERNAME}
accessKey: ${BROWSERSTACK_ACCESS_KEY}
platforms:
  - { os: ios, osVersion: '15', deviceName: iPhone 12, browserName: safari }
  - { os: android, osVersion: '9.0', deviceName: Samsung Galaxy S8, browserName: chrome }
```
