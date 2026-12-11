package server.util;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static server.util.LobbyTesting.account;
import static server.util.LobbyTesting.waitForUserCount;

import java.util.Set;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import server.accounts.DiscordAccount;

/**
 * #141: every packet to a player or a signed-in spectator carries {@code discord}, the Discord
 * account of each person it names, keyed by the name it shows them under (a seat's name in a
 * game). A signed-out spectator's packets carry none, and nobody without Discord details (a test
 * account, a bot) has an entry. A seat keeps its entry for the whole game, as it keeps the seat.
 */
public class LobbyDiscordTest {
    private static final DiscordAccount ANN = new DiscordAccount("111", "ann.d",
            "https://cdn.discordapp.com/avatars/111/a1.png?size=64", "https://cdn.discordapp.com/embed/avatars/0.png");
    private static final DiscordAccount ANN_AGAIN = new DiscordAccount("111", "ann.again",
            "https://cdn.discordapp.com/embed/avatars/0.png", "https://cdn.discordapp.com/embed/avatars/0.png");
    private static final DiscordAccount BOB = new DiscordAccount("222", "bob_b",
            "https://cdn.discordapp.com/avatars/222/b2.png?size=64", "https://cdn.discordapp.com/embed/avatars/0.png");

    private float savedGrace;

    @Before
    public void saveGraceWindow() {
        savedGrace = Lobby.PLAYER_TIMEOUT_IN_SEC;
    }

    @After
    public void restoreGraceWindow() {
        Lobby.PLAYER_TIMEOUT_IN_SEC = savedGrace;
    }

    /** Adds a new connection as the player shown as {@code name}, with these Discord details (null for none). */
    private static FakeSocket join(Lobby lobby, String name, DiscordAccount discord) {
        FakeSocket socket = FakeSocket.open();
        lobby.addUser(socket.ctx, account(name), name, null, discord);
        return socket;
    }

    /** Seats P1..P5, P1 with Ann's Discord account and P2 with Bob's, and starts a game of them. */
    private static FakeSocket[] startGame(Lobby lobby) {
        FakeSocket[] players = new FakeSocket[5];
        for (int i = 0; i < 5; i++) {
            String name = "P" + (i + 1);
            players[i] = join(lobby, name, i == 0 ? ANN : i == 1 ? BOB : null);
            lobby.trySetUserIcon("p" + (i + 1), players[i].ctx);
        }
        lobby.startNewGame();
        return players;
    }

    /** Sends everyone the state, under the lobby's lock, and returns what {@code socket} got. */
    private static JSONObject read(Lobby lobby, FakeSocket socket) {
        synchronized (lobby) {
            lobby.sendStateToAll();
            return socket.last();
        }
    }

    private static Set<String> named(JSONObject packet) {
        return packet.getJSONObject("discord").keySet();
    }

    @Test
    public void aPlayersPacketNamesEachPersonsDiscordAccountByTheirName() {
        Lobby lobby = new Lobby();
        join(lobby, "Ann", ANN);
        FakeSocket bob = join(lobby, "Bob", null);

        JSONObject packet = read(lobby, bob);
        assertEquals("lobby", packet.getString("type"));
        // Bob, a test account, and the bots the lobby would seat have none.
        assertEquals(3, packet.getJSONArray("bots").length());
        assertEquals(Set.of("Ann"), named(packet));
        assertEquals(ANN.toJson(), packet.getJSONObject("discord").getJSONObject("Ann").toMap());
    }

    @Test
    public void aPacketWithNoOneOnDiscordStillSaysSo() {
        Lobby lobby = new Lobby();
        FakeSocket bob = join(lobby, "Bob", null);
        assertEquals(Set.of(), named(read(lobby, bob)));
    }

    @Test
    public void onlyASignedInSpectatorIsSentThem() {
        Lobby lobby = new Lobby();
        FakeSocket signedOut = FakeSocket.open();
        lobby.addSpectator(signedOut.ctx);
        FakeSocket signedIn = FakeSocket.open();
        lobby.addSpectator(signedIn.ctx, new Lobby.Watcher(account("Watcher"), "Watcher", null));
        FakeSocket[] players = startGame(lobby);

        read(lobby, players[0]);
        assertEquals("game", signedOut.last().getString("type"));
        assertFalse(signedOut.last().has("discord"));
        assertEquals(Set.of("P1", "P2"), named(signedIn.last()));

        lobby.dropGame();
        read(lobby, players[0]);
        assertEquals("lobby", signedOut.last().getString("type"));
        assertFalse(signedOut.last().has("discord"));
        assertEquals(Set.of("P1", "P2"), named(signedIn.last()));
    }

    @Test
    public void aGameKeysThemBySeatAndASeatKeepsThemForTheWholeGame() throws Exception {
        Lobby lobby = new Lobby();
        FakeSocket[] players = startGame(lobby);
        JSONObject packet = read(lobby, players[2]);
        assertEquals("game", packet.getString("type"));
        assertEquals(Set.of("P1", "P2"), named(packet));
        assertEquals(BOB.toJson(), packet.getJSONObject("discord").getJSONObject("P2").toMap());

        // P1's connection drops for longer than the grace window: the seat is still theirs, and so
        // is their Discord account, as an executed player's is.
        Lobby.PLAYER_TIMEOUT_IN_SEC = 0.05f;
        synchronized (lobby) {
            lobby.removeUser(players[0].ctx);
        }
        waitForUserCount(lobby, 4);
        assertEquals(Set.of("P1", "P2"), named(read(lobby, players[2])));
    }

    @Test
    public void theyFollowARename() {
        Lobby lobby = new Lobby();
        FakeSocket ann = join(lobby, "Ann", ANN);
        lobby.rename(account("Ann"), "Zed");
        assertEquals(Set.of("Zed"), named(read(lobby, ann)));
    }

    @Test
    public void aNewConnectionBringsTheAccountsDetailsAsTheyAreNow() {
        Lobby lobby = new Lobby();
        FakeSocket bob = join(lobby, "Bob", null);
        FakeSocket ann = FakeSocket.open();
        lobby.addUser(ann.ctx, account("Ann"), "Ann", "key", ANN);

        // The same page back on a new connection, signed in to Discord again since.
        lobby.addUser(FakeSocket.open().ctx, account("Ann"), "Ann", "key", ANN_AGAIN);
        assertEquals(ANN_AGAIN.toJson(), read(lobby, bob).getJSONObject("discord").getJSONObject("Ann").toMap());
    }

    /** The overloads that pass no Discord details read none, so they keep what the lobby has, never clearing it. */
    @Test
    public void aConnectionAddedWithoutDetailsKeepsTheAccountsDetails() {
        Lobby lobby = new Lobby();
        FakeSocket bob = join(lobby, "Bob", null);
        lobby.addUser(FakeSocket.open().ctx, account("Ann"), "Ann", "key", ANN);

        lobby.addUser(FakeSocket.open().ctx, account("Ann"), "Ann", "key");
        assertEquals(ANN.toJson(), read(lobby, bob).getJSONObject("discord").getJSONObject("Ann").toMap());
    }

    @Test
    public void theyGoWhenThePersonLeaves() throws Exception {
        Lobby.PLAYER_TIMEOUT_IN_SEC = 0.05f;
        Lobby lobby = new Lobby();
        FakeSocket ann = join(lobby, "Ann", ANN);
        FakeSocket bob = join(lobby, "Bob", null);
        synchronized (lobby) {
            lobby.removeUser(ann.ctx);
        }
        waitForUserCount(lobby, 1);
        assertEquals(Set.of(), named(read(lobby, bob)));

        // Back as an account with no Discord details: none are left over from before.
        join(lobby, "Ann", null);
        assertEquals(Set.of(), named(read(lobby, bob)));
    }
}
