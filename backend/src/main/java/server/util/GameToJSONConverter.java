package server.util;

import game.GameState;
import game.SecretHitlerGame;
import game.datastructures.Identity;
import game.datastructures.Player;
import game.datastructures.Policy;
import org.json.JSONObject;

import java.util.List;
import java.util.function.Predicate;

/**
 * Converts a SecretHitlerGame to a JSONObject that represents the game state.
 */
public class GameToJSONConverter {
    /**
     * Creates a JSON object from a SecretHitlerGame that represents its state.
     * 
     * @param game the SecretHitlerGame to convert.
     * @param name the name of the user to create JSON content for. This is used
     *             to determine what player identity information to send to the
     *             user.
     * @param gameId the game's record ID ({@code Lobby.gameId()}), or null to leave it out.
     * @throws NullPointerException if {@code game} is null.
     * @return a JSONObject with the following properties:
     *         - {@code gameId}: the game's record ID, the same in every packet of the game, to
     *         players and spectators alike (left out when null). It is not a secret.
     *         - {@code state}: the state of the game.
     *         - {@code player-order}: an array of names representing the order of
     *         the players in the game.
     *
     *         - {@code players}: a JSONObject map, with keys that are a player's
     *         {@code username}.
     *         Each {@code username} key maps to an object with the properties
     *         {@code id} (String),
     *         {@code alive} (boolean), and {@code investigated} (boolean), to
     *         represent the player.
     *         The identity is either this.HITLER, this.FASCIST, or this.LIBERAL.
     *         Ex: {"player1":{"alive": true, "investigated": false, "id":
     *         "LIBERAL"}}.
     *
     *         - {@code president}: the username of the current president.
     *         - {@code chancellor}: the username of the current chancellor (can be
     *         null).
     *         - {@code last-president}: The username of the last president that
     *         presided over a legislative session.
     *         - {@code last-chancellor}: The username of the last chancellor that
     *         presided over a legislative session.
     *         - {@code draw-size}: The size of the draw deck.
     *         - {@code discard-size}: The size of the discard deck.
     *         - {@code fascist-policies}: The number of passed fascist policies.
     *         - {@code liberal-policies}: The number of passed liberal policies.:
     *         - {@code user-votes}: A map from each user to their vote from the
     *         last chancellor nomination.
     *         - {@code president-choices}: The choices for the president during the
     *         legislative session (only in game state LEGISLATIVE_PRESIDENT, and only
     *         in the president's packet).
     *         - {@code chancellor-choices}: The choices for the chancellor during
     *         the legislative session (only in game state LEGISLATIVE_CHANCELLOR, and
     *         only in the chancellor's packet).
     *         - {@code peek}: The top three policies of the draw pile (only in game
     *         state PRESIDENTIAL_POWER_PEEK, and only in the president's packet).
     *         - {@code veto-occurred}: Set to true if a veto has already taken
     *         place on this legislative session.
     */
    public static JSONObject convert(SecretHitlerGame game, String userName, String gameId) {
        if (game == null) {
            throw new NullPointerException();
        }

        // getState() is what notices a policy victory; hasGameFinished() alone can lag behind it.
        game.getState();
        // Players should only be shown all roles under specific circumstances.
        Identity role = game.getPlayer(userName).getIdentity();
        boolean showAllRoles = game.hasGameFinished() || role == Identity.FASCIST
                || (role == Identity.HITLER && game.getPlayerList().size() <= 6);

        System.out.println("Show all roles: " + showAllRoles);

        // Only include player role for self or under specific rules
        JSONObject out = publicState(game, gameId, player -> player.getUsername().equals(userName) || showAllRoles);

        // A hand or the peek goes only to the player holding it (ShrimpCryptid/Secret-Hitler-Online#208).
        boolean isPresident = userName.equals(game.getCurrentPresident());
        boolean isChancellor = userName.equals(game.getCurrentChancellor());
        if (game.getState() == GameState.LEGISLATIVE_PRESIDENT && isPresident) {
            out.put("presidentChoices", convertPolicyListToStringArray(game.getPresidentLegislativeChoices()));
        }
        if (game.getState() == GameState.LEGISLATIVE_CHANCELLOR && isChancellor) {
            out.put("chancellorChoices", convertPolicyListToStringArray(game.getChancellorLegislativeChoices()));
        }
        if (game.getState() == GameState.PRESIDENTIAL_POWER_PEEK && isPresident) {
            out.put("peek", convertPolicyListToStringArray(game.getPeek()));
        }

        return out;
    }

    /**
     * Creates the state a spectator receives: the public fields of {@code convert}, with no
     * player's role until the game has finished, and never a hand or the peek. A finished game's
     * packet is the same as a player's. It carries {@code gameId} as a player's does.
     *
     * @param game the SecretHitlerGame to convert.
     * @param gameId the game's record ID ({@code Lobby.gameId()}), or null to leave it out.
     * @throws NullPointerException if {@code game} is null.
     */
    public static JSONObject convertForSpectator(SecretHitlerGame game, String gameId) {
        if (game == null) {
            throw new NullPointerException();
        }
        // getState() is what notices a policy victory; hasGameFinished() alone can lag behind it.
        game.getState();
        boolean finished = game.hasGameFinished();
        return publicState(game, gameId, player -> finished);
    }

    /**
     * The fields every viewer of the game may see, with each player's role ({@code id}) only
     * where {@code showRole} allows it, and the game's record ID (org.json leaves out a null).
     */
    private static JSONObject publicState(SecretHitlerGame game, String gameId, Predicate<Player> showRole) {
        JSONObject out = new JSONObject();
        out.put("gameId", gameId);
        JSONObject playerData = new JSONObject();
        String[] playerOrder = new String[game.getPlayerList().size()];
        List<Player> playerList = game.getPlayerList();

        for (int i = 0; i < playerList.size(); i++) {
            JSONObject playerObj = new JSONObject();
            Player player = playerList.get(i);

            playerObj.put("alive", player.isAlive());
            if (showRole.test(player)) {
                playerObj.put("id", player.getIdentity().toString());
            }
            playerObj.put("investigated", player.hasBeenInvestigated());

            playerData.put(player.getUsername(), playerObj);
            playerOrder[i] = player.getUsername();
        }

        out.put("players", playerData);
        out.put("playerOrder", playerOrder);

        out.put("president", game.getCurrentPresident());
        out.put("chancellor", game.getCurrentChancellor());
        out.put("state", game.getState().toString());
        out.put("lastState", game.getLastState().toString());
        out.put("lastPresident", game.getLastPresident());
        out.put("lastChancellor", game.getLastChancellor());
        out.put("targetUser", game.getTarget());

        out.put("electionTracker", game.getElectionTracker());
        out.put("electionTrackerAdvanced", game.didElectionTrackerAdvance());

        out.put("lastPolicy", game.getLastEnactedPolicy().toString().toUpperCase());

        out.put("drawSize", game.getDrawSize());
        out.put("discardSize", game.getDiscardSize());
        out.put("fascistPolicies", game.getNumFascistPolicies());
        out.put("liberalPolicies", game.getNumLiberalPolicies());
        out.put("userVotes", game.getVotes());
        out.put("vetoOccurred", game.didVetoOccurThisTurn());
        return out;
    }

    /**
     * Converts a list of policies into a string array.
     * 
     * @param list the list of policies.
     * @return a string array with the same length as the list, where each index is
     *         either "FASCIST" or "LIBERAL"
     *         according to the type of the Policy at that index in the list.
     */
    public static String[] convertPolicyListToStringArray(List<Policy> list) {
        String[] out = new String[list.size()];
        for (int i = 0; i < list.size(); i++) {
            out[i] = list.get(i).getType().toString();
        }
        return out;
    }
}
