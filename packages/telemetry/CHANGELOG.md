# What changed in telemetry

## 0.3.0

- each call of a model is measured: which one, for which agent, its tokens and its cost (#2)

## 0.2.0

- **Important.** Errors in the browsers of visitors are sent too, where SENTRY_DSN is set. Say so where you tell people what you do with their data, or leave it out: telemetry({ browsers: false }).
- What breaks in the browser of a visitor is sent too, with the line you wrote. Addresses, mail addresses and long numbers leave the words of every error first (#1)

## 0.1.0

- first version
