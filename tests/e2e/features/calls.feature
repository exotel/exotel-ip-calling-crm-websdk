Feature: Placing and receiving calls

  Scenario: A placed call is reported to the app
    Given an agent who is online
    When the app places a call
    Then the app is told "success" once

  Scenario: The server refuses a call
    Given an agent who is online
    And the server answers the call request with status 500
    When the app places a call
    Then the app is told "failed" once

  Scenario: The app fails while handling a placed call
    Given an agent who is online
    And the app's call result callback fails
    When the app places a call
    Then the app is told "success" once
    And the page reports the app's own error

  Scenario: The app does not ask for the call result
    Given an agent who is online
    And the app gives no call result callback
    When the app places a call
    Then the server receives 1 call request
    And the page reports no error

  Scenario: An incoming call reaches the app
    Given an agent who is online
    When a customer calls the agent
    Then the app is told about an "incoming" call

  Scenario: The app fails while handling an incoming call
    Given an app whose call callback fails
    And an agent who is online
    When a customer calls the agent
    Then the app is told about an "incoming" call
    And the page reports the app's own error

  Scenario: The app's session callback fails during an incoming call
    Given an app whose session callback fails
    And an agent who is online
    When a customer calls the agent
    Then the app is told about an "incoming" call
    And the page reports the app's own error

  Scenario: One key tone outside a call
    Given an agent who is online
    When the app sends the key tones "5"
    Then the console shows "SendDTMF: no call in progress"

  Scenario: Two key tones at once
    Given an agent who is online
    When the app sends the key tones "55"
    Then the console shows "SendDTMF: invalid dtmf input"
