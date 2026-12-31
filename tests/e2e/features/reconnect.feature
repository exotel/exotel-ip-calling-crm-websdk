Feature: An agent's softphone comes back after a network drop
  The app may leave out its callbacks, or have a bug in them. Neither may keep an agent offline.

  Scenario: The app gives no register callback
    Given an app that gives no register callback
    And an agent who is online
    When the network drops
    Then the agent comes back online
    And the agent has registered 2 times in all

  Scenario: The app gives empty callbacks
    Given an app that gives empty register and session callbacks
    And an agent who is online
    When the network drops
    Then the agent comes back online

  Scenario: The app is told about the drop and the return
    Given an app that listens for register events
    And an agent who is online
    When the network drops
    Then the agent comes back online
    And the app was told "unregistered" and then "registered"

  Scenario: The app's register callback fails
    Given an app whose register callback fails
    And an agent who is online
    When the network drops
    Then the agent comes back online
    And the page reports the app's own error

  Scenario: The app's session callback fails
    Given an app whose session callback fails
    And an agent who is online
    When the network drops
    Then the agent comes back online
    And the page reports the app's own error

  Scenario: The network drops again after the agent has come back
    Given an app that gives no register callback
    And an agent who has already come back from one network drop
    When the network drops
    Then the agent comes back online
    And the agent has registered 3 times in all

  Scenario: An agent who went offline on purpose stays offline
    Given an app that gives no register callback
    And an agent who is online
    When the agent goes offline on purpose
    Then the agent is still offline 10 seconds later
