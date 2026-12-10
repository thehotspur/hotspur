<p align="center">
  <img src="assets/hotspur.png" alt="The Hotspur mascot, in goggles and an orange scarf" width="280" />
</p>

# hotspur

[![Package Version](https://img.shields.io/hexpm/v/hotspur?style=for-the-badge&color=75618E)](https://hex.pm/packages/hotspur)
[![Tests](https://img.shields.io/github/actions/workflow/status/thehotspur/hotspur/test.yml?style=for-the-badge&label=tests)](https://github.com/thehotspur/hotspur/actions/workflows/test.yml)

A web framework for Pooka on Whiplash.

## Installation

```sh
pooka add hotspur
```

The `hotspur` command-line tool creates and serves projects:

```sh
curl -fsSL https://raw.githubusercontent.com/thehotspur/hotspur/main/install.sh | sh
```

## Example

```pooka
module main

import hotspur as app
import pooka/http
import pooka/otp
import whiplash

main() {
  let routes = [app.get("/", fn(_request) { http.text(200, "Hello, Joe!") })]
  let assert Ok(_) = app.start(whiplash.options(8080), routes, app.Environment.Development)
  otp.sleep_forever()
}
```

## Licence

Licensed under the [Apache License, Version 2.0](LICENSE).
