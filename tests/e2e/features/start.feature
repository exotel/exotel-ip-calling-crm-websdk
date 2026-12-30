Feature: Starting the softphone
  The softphone starts only when the app, its settings and the agent's user mapping all load.
  Otherwise the app gets an error it can show.

  Scenario: Everything loads
    Given an app that connects the agent automatically
    When the app starts the softphone
    Then the agent comes online

  Scenario: The app connects the agent itself
    Given an app that does not connect the agent automatically
    When the app starts the softphone
    Then the softphone starts
    And the agent is still offline 10 seconds later

  Scenario: The app is unknown
    Given the server answers the app request with status 404
    When the app starts the softphone
    Then starting fails with "App not found"

  Scenario: The app settings cannot be loaded
    Given the server answers the app settings request with status 500
    When the app starts the softphone
    Then starting fails with "Error fetching app setting. Status: 500"

  Scenario: The agent has no user mapping
    Given the server answers the user mapping request with status 404
    When the app starts the softphone
    Then starting fails with "User mapping not found"

  Scenario: The user mapping reply carries the lowest error code
    Given the user mapping reply carries code 400
    When the app starts the softphone
    Then starting fails with "Error fetching user mapping"

  Scenario: The user mapping reply carries a code just below the error codes
    Given the user mapping reply carries code 399
    When the app starts the softphone
    Then the softphone starts
