package server.util;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;
import static server.util.LobbyTesting.join;
import static server.util.LobbyTesting.strings;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.ObjectInputStream;
import java.io.ObjectOutputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONObject;
import org.junit.Test;
import server.GameDriver;
import server.Secrets;

public class LobbySpectatorTest {

    /** Adds players "P1".."Pn" with portraits p1..pn. */
    private static List<FakeSocket> addPlayers(Lobby lobby, int count) {
        List<FakeSocket> players = new ArrayList<>();
        for (int i = 1; i <= count; i++) {
            FakeSocket player = FakeSocket.open();
            join(lobby, player.ctx, "P" + i);
            lobby.trySetUserIcon("p" + i, player.ctx);
            players.add(player);
        }
        return players;
    }

    /** JUnit 4.12 has no assertThrows. */
    private static void expectIllegalArgument(Runnable call) {
        try {
            call.run();
            fail("expected an IllegalArgumentException");
        } catch (IllegalArgumentException expected) {
            // as expected
        }
    }

    @Test
    public void aSpectatorTakesNoSeat() {
        Lobby lobby = new Lobby();
        addPlayers(lobby, 3);
        lobby.addSpectator(FakeSocket.open().ctx);
        lobby.addSpectator(FakeSocket.open().ctx);
        assertEquals(3, lobby.getUserCount());
        assertEquals(2, lobby.getSpectatorCount());
        assertFalse(lobby.isFull());
        assertEquals(Set.of("P1", "P2", "P3"), new HashSet<>(lobby.getUserNames()));

        Lobby full = new Lobby();
        addPlayers(full, 10);
        full.addSpectator(FakeSocket.open().ctx);
        assertTrue(full.isFull());
        assertEquals(10, full.getUserCount());
    }

    @Test
    public void spectatorsGetEveryUpdate() {
        Lobby lobby = new Lobby();
        List<FakeSocket> players = addPlayers(lobby, 2);
        FakeSocket spectator = FakeSocket.open();
        lobby.addSpectator(spectator.ctx);

        lobby.updateAllUsers();

        JSONObject packet = spectator.last();
        assertEquals("lobby", packet.getString("type"));
        assertEquals(Set.of("P1", "P2"), new HashSet<>(strings(packet.getJSONArray("usernames"))));
        assertEquals("p1", packet.getJSONObject("icon").getString("P1"));
        assertEquals(1, packet.getInt("spectatorCount"));
        for (FakeSocket player : players) {
            assertEquals(1, player.last().getInt("spectatorCount"));
        }
    }

    @Test
    public void spectatorsGetTheSpectatorPacketDuringAGame() {
        Lobby lobby = new Lobby();
        List<FakeSocket> players = addPlayers(lobby, 5);
        lobby.startNewGame();
        FakeSocket spectator = FakeSocket.open();
        lobby.addSpectator(spectator.ctx);

        lobby.updateAllUsers();

        JSONObject packet = spectator.last();
        assertEquals("game", packet.getString("type"));
        assertEquals(1, packet.getInt("spectatorCount"));
        assertEquals(List.of(), Secrets.find(packet));
        JSONObject icons = packet.getJSONObject("icon");
        assertEquals("the portraits are keyed by seat name", Set.of("P1", "P2", "P3", "P4", "P5"), icons.keySet());
        for (int i = 0; i < players.size(); i++) {
            assertEquals("p" + (i + 1), icons.getString("P" + (i + 1)));
            JSONObject own = players.get(i).last().getJSONObject("players").getJSONObject("P" + (i + 1));
            assertTrue("P" + (i + 1) + " sees their own role", own.has("id"));
        }
    }

    @Test
    public void playersGetTheSameKeysPlusTheCount() {
        Lobby lobby = new Lobby();
        List<FakeSocket> players = addPlayers(lobby, 5);
        lobby.startNewGame();
        lobby.updateAllUsers();

        Set<String> expected = new HashSet<>(GameToJSONConverter.convert(lobby.game(), "P1", lobby.gameId()).keySet());
        // A player is signed in, so their packets carry every person's Discord account (#141), and
        // every packet says who is watching (#142).
        expected.addAll(Set.of("type", "icon", "spectatorCount", "watchers", "you", "discord"));
        assertEquals(expected, players.get(0).last().keySet());
        assertEquals(0, players.get(0).last().getInt("spectatorCount"));
    }

    /** A signed-out spectator's packets carry no {@code you}, and no Discord account (#141), but who is watching (#142). */
    @Test
    public void aSignedOutSpectatorGetsTheSpectatorKeysPlusTheCount() {
        Lobby lobby = new Lobby();
        addPlayers(lobby, 5);
        FakeSocket spectator = FakeSocket.open();
        lobby.addSpectator(spectator.ctx);
        lobby.startNewGame();
        lobby.updateAllUsers();

        Set<String> expected = new HashSet<>(GameToJSONConverter.convertForSpectator(lobby.game(), lobby.gameId()).keySet());
        expected.addAll(Set.of("type", "icon", "spectatorCount", "watchers"));
        assertEquals(expected, spectator.last().keySet());
    }

    @Test
    public void aSpectatorOnlyLobbyIsInactive() {
        long minutes = Lobby.LOBBY_TIMEOUT_DURATION_IN_MIN;
        Lobby lobby;
        Lobby.LOBBY_TIMEOUT_DURATION_IN_MIN = 0; // the lobby starts out timed out
        try {
            lobby = new Lobby();
        } finally {
            Lobby.LOBBY_TIMEOUT_DURATION_IN_MIN = minutes;
        }
        FakeSocket player = FakeSocket.open();
        FakeSocket spectator = FakeSocket.open();
        join(lobby, player.ctx, "P1");
        lobby.addSpectator(spectator.ctx);
        lobby.removeUser(player.ctx);

        lobby.recordActivity(spectator.ctx);
        assertTrue("a spectator does not keep the lobby alive", lobby.hasTimedOut());

        FakeSocket next = FakeSocket.open();
        join(lobby, next.ctx, "P2");
        lobby.recordActivity(next.ctx);
        assertFalse("a player does", lobby.hasTimedOut());
    }

    @Test
    public void connectionsIncludeSpectators() {
        Lobby lobby = new Lobby();
        FakeSocket player = addPlayers(lobby, 1).get(0);
        FakeSocket spectator = FakeSocket.open();
        lobby.addSpectator(spectator.ctx);
        assertTrue(lobby.isSpectator(spectator.ctx));
        assertFalse(lobby.isSpectator(player.ctx));
        assertEquals(Set.of(player.ctx, spectator.ctx), new HashSet<>(lobby.getConnections()));

        lobby.removeSpectator(spectator.ctx);
        assertFalse(lobby.isSpectator(spectator.ctx));
        assertEquals(0, lobby.getSpectatorCount());
        assertEquals(Set.of(player.ctx), new HashSet<>(lobby.getConnections()));
    }

    @Test
    public void addSpectatorRejectsAPlayerOrASecondAdd() {
        Lobby lobby = new Lobby();
        FakeSocket player = addPlayers(lobby, 1).get(0);
        FakeSocket spectator = FakeSocket.open();
        lobby.addSpectator(spectator.ctx);
        expectIllegalArgument(() -> lobby.addSpectator(player.ctx));
        expectIllegalArgument(() -> lobby.addSpectator(spectator.ctx));
        expectIllegalArgument(() -> lobby.removeSpectator(player.ctx));
    }

    @Test
    public void aClosingSocketDoesNotStopABroadcast() {
        Lobby lobby = new Lobby();
        List<FakeSocket> players = addPlayers(lobby, 5);
        lobby.startNewGame();
        FakeSocket closing = FakeSocket.closing();
        FakeSocket watcher = FakeSocket.open();
        lobby.addSpectator(closing.ctx);
        lobby.addSpectator(watcher.ctx);

        lobby.updateAllUsers();
        assertEquals("game", watcher.last().getString("type"));
        for (FakeSocket player : players) {
            assertEquals("game", player.last().getString("type"));
        }

        // The packet that ends the game still reaches everyone, and the game is still cleared.
        GameDriver.playOut(lobby.game(), game -> {
        });
        lobby.updateAllUsers();
        assertFalse("the finished game is cleared", lobby.isInGame());
        assertTrue("the watcher saw the end", watcher.last().getJSONObject("players").getJSONObject("P1").has("id"));
    }

    @Test
    public void spectatorsAreNotBackedUp() throws Exception {
        Lobby lobby = new Lobby();
        addPlayers(lobby, 1);
        lobby.addSpectator(FakeSocket.open().ctx);

        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ObjectOutputStream out = new ObjectOutputStream(bytes)) {
            out.writeObject(lobby);
        }
        Lobby copy;
        try (ObjectInputStream in = new ObjectInputStream(new ByteArrayInputStream(bytes.toByteArray()))) {
            copy = (Lobby) in.readObject();
        }

        assertEquals(0, copy.getSpectatorCount());
        FakeSocket spectator = FakeSocket.open();
        copy.addSpectator(spectator.ctx);
        assertTrue(copy.isSpectator(spectator.ctx));
    }
}
