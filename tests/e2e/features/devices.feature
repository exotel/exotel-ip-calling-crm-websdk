Feature: Switching the microphone and speaker
  The app hears once whether a switch worked. A bug in the app's callback never turns into a second result.

  Scenario: The microphone is switched
    Given an agent who is online
    When the app switches the microphone
    Then the app is told once that the switch worked

  Scenario: The app fails while handling a switched microphone
    Given an agent who is online
    And the app's device result callback fails
    When the app switches the microphone
    Then the app is told once that the switch worked
    And the page reports the app's own error

  Scenario: The app fails while handling a refused microphone
    Given an agent who is online
    And the browser refuses to switch devices
    And the app's device result callback fails
    When the app switches the microphone
    Then the app is told once that the switch failed
    And the page reports the app's own error

  Scenario: The app does not ask for the microphone result
    Given an agent who is online
    And the app gives no device result callback
    When the app switches the microphone
    Then the page reports no error

  Scenario: The microphone is switched before the softphone starts
    Given a softphone that has not been started
    And the app's device result callback fails
    When the app switches the microphone
    Then the app is told once that the switch failed
    And the page reports the app's own error

  Scenario: The speaker is switched
    Given an agent who is online
    When the app switches the speaker
    Then the app is told once that the switch worked

  Scenario: The app fails while handling a switched speaker
    Given an agent who is online
    And the app's device result callback fails
    When the app switches the speaker
    Then the app is told once that the switch worked
    And the page reports the app's own error

  Scenario: The app fails while handling a refused speaker
    Given an agent who is online
    And the browser refuses to switch devices
    And the app's device result callback fails
    When the app switches the speaker
    Then the app is told once that the switch failed
    And the page reports the app's own error

  Scenario: The app does not ask for the speaker result
    Given an agent who is online
    And the app gives no device result callback
    When the app switches the speaker
    Then the page reports no error

  Scenario: The speaker is switched before the softphone starts
    Given a softphone that has not been started
    And the app's device result callback fails
    When the app switches the speaker
    Then the app is told once that the switch failed
    And the page reports the app's own error
