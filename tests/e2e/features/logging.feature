Feature: Logs never carry credentials or phone numbers

  Scenario: Normal use with debug lines off
    Given an agent who is online
    When the app places a call
    Then neither the console nor the stored logs hold a credential or phone number
    And the console shows no debug lines

  Scenario: Normal use with debug lines on
    Given debug lines are on
    And an agent who is online
    When the app places a call
    Then the console shows "MakeCall: call placed"
    And neither the console nor the stored logs hold a credential or phone number

  Scenario: Six digits in a row are kept
    Given debug lines are on
    And an agent who is online
    When a session event named "line 123456" arrives
    Then the console shows "session event: line 123456"

  Scenario: Seven digits in a row are hidden
    Given debug lines are on
    And an agent who is online
    When a session event named "line 1234567" arrives
    Then the console shows "session event: line [redacted]"
