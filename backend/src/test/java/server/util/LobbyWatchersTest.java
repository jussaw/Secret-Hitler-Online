package server.util;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static server.util.LobbyTesting.account;
import static server.util.LobbyTesting.strings;

import java.util.List;
import java.util.Set;
import org.json.JSONObject;
import org.junit.Test;
import server.accounts.DiscordAccount;

/**
 * #142: every lobby and game packet, to anyone, carries {@code watchers} beside
 * {@code spectatorCount}: the names of the signed-in watchers, each account once, in the order they
 * began watching, how many watchers it cannot name (signed out, or an account with no name yet),
 * and {@code you}, the viewer's own name among them when the viewer's account is watching. Packets
 * to signed-in viewers carry the named watchers' Discord accounts in {@code discord}, by name, as
 * they carry the players'.
 */
public class LobbyWatchersTest {
    private static final DiscordAccount ROWAN = new DiscordAccount("80351110224678912", "rowan.d",
            "https://cdn.discordapp.com/avatars/80351110224678912/a1.png?size=64",
            "https://cdn.discordapp.com/embed/avatars/5.png");

    /** Adds a new connection as the player shown as {@code name}, with a portrait. */
    private static FakeSocket join(Lobby lobby, String name, int portrait) {
        FakeSocket socket = FakeSocket.open();
        LobbyTesting.join(lobby, socket.ctx, name);
        lobby.trySetUserIcon("p" + portrait, socket.ctx);
        return socket;
    }

    /** Adds a spectator watching as {@code watcher}, or signed out for null. */
    private static FakeSocket watch(Lobby lobby, Lobby.Watcher watcher) {
        FakeSocket socket = FakeSocket.open();
        lobby.addSpectator(socket.ctx, watcher);
        return socket;
    }

    /** The watcher signed in as the account of {@code name}, with these Discord details (null for none). */
    private static Lobby.Watcher watcher(String name, DiscordAccount discord) {
        return new Lobby.Watcher(account(name), name, discord);
    }

    /** Sends everyone the state, under the lobby's lock, and returns what {@code socket} got. */
    private static JSONObject read(Lobby lobby, FakeSocket socket) {
        synchronized (lobby) {
            lobby.sendStateToAll();
            return socket.last();
        }
    }

    private static List<String> names(JSONObject packet) {
        return strings(packet.getJSONObject("watchers").getJSONArray("names"));
    }

    private static int unnamed(JSONObject packet) {
        return packet.getJSONObject("watchers").getInt("unnamed");
    }

    @Test
    public void aSignedInWatcherIsNamedAndASignedOutOneOnlyCountedInEveryPacket() {
        Lobby lobby = new Lobby();
        FakeSocket[] players = new FakeSocket[5];
        for (int i = 0; i < 5; i++) {
            players[i] = join(lobby, "P" + (i + 1), i + 1);
        }
        FakeSocket rowan = watch(lobby, watcher("Rowan", ROWAN));
        FakeSocket signedOut = watch(lobby, null);

        for (String type : List.of("lobby", "game")) {
            if (type.equals("game")) {
                lobby.startNewGame();
            }
            read(lobby, players[0]);
            for (FakeSocket viewer : List.of(players[0], rowan, signedOut)) {
                JSONObject packet = viewer.last();
                assertEquals(type, packet.getString("type"));
                assertEquals(type, List.of("Rowan"), names(packet));
                assertEquals(type, 1, unnamed(packet));
                assertEquals(type, 2, packet.getInt("spectatorCount"));
            }
            assertEquals(type, "Rowan", rowan.last().getJSONObject("watchers").getString("you"));
            assertFalse(type, players[0].last().getJSONObject("watchers").has("you"));
            assertFalse(type, signedOut.last().getJSONObject("watchers").has("you"));
        }
    }

    @Test
    public void onlySignedInViewersAreSentTheWatchersDiscordAccounts() {
        Lobby lobby = new Lobby();
        FakeSocket player = join(lobby, "Ann", 1);
        FakeSocket rowan = watch(lobby, watcher("Rowan", ROWAN));
        FakeSocket noDiscord = watch(lobby, watcher("Sam", null));
        FakeSocket signedOut = watch(lobby, null);

        read(lobby, player);
        for (FakeSocket viewer : List.of(player, rowan, noDiscord)) {
            JSONObject discord = viewer.last().getJSONObject("discord");
            assertEquals(Set.of("Rowan"), discord.keySet());
            assertEquals(ROWAN.toJson(), discord.getJSONObject("Rowan").toMap());
        }
        assertEquals(List.of("Rowan", "Sam"), names(signedOut.last()));
        assertFalse(signedOut.last().has("discord"));
    }

    @Test
    public void anAccountIsListedOnceHoweverManyTabsItWatchesFrom() {
        Lobby lobby = new Lobby();
        FakeSocket player = join(lobby, "Ann", 1);
        FakeSocket first = watch(lobby, watcher("Rowan", ROWAN));
        watch(lobby, watcher("Sam", null));
        FakeSocket second = watch(lobby, watcher("Rowan", ROWAN));

        JSONObject packet = read(lobby, player);
        assertEquals(List.of("Rowan", "Sam"), names(packet));
        assertEquals(0, unnamed(packet));
        assertEquals(3, packet.getInt("spectatorCount"));

        synchronized (lobby) {
            lobby.removeSpectator(first.ctx);
        }
        assertEquals(Set.of("Rowan", "Sam"), Set.copyOf(names(read(lobby, player))));
        synchronized (lobby) {
            lobby.removeSpectator(second.ctx);
        }
        assertEquals(List.of("Sam"), names(read(lobby, player)));
    }

    @Test
    public void anAccountWithNoNameYetIsCountedOnceUntilItChoosesOne() {
        Lobby lobby = new Lobby();
        FakeSocket player = join(lobby, "Ann", 1);
        FakeSocket nameless = watch(lobby, new Lobby.Watcher(account("New"), null, ROWAN));
        // The same account in a second tab is the same person: counted once.
        watch(lobby, new Lobby.Watcher(account("New"), null, ROWAN));

        JSONObject packet = read(lobby, player);
        assertEquals(List.of(), names(packet));
        assertEquals(1, unnamed(packet));
        assertEquals(Set.of(), packet.getJSONObject("discord").keySet());
        // Signed in all the same: it is sent the players' Discord accounts, as it was before #142.
        assertTrue(nameless.last().has("discord"));
        assertFalse(nameless.last().getJSONObject("watchers").has("you"));

        assertTrue(lobby.rename(account("New"), "Newt"));
        packet = read(lobby, player);
        assertEquals(List.of("Newt"), names(packet));
        assertEquals(0, unnamed(packet));
        assertEquals(Set.of("Newt"), packet.getJSONObject("discord").keySet());
        assertEquals("Newt", nameless.last().getJSONObject("watchers").getString("you"));
    }

    @Test
    public void aRenameRenamesTheWatcherInPlace() {
        Lobby lobby = new Lobby();
        FakeSocket player = join(lobby, "Ann", 1);
        watch(lobby, watcher("Rowan", ROWAN));
        watch(lobby, watcher("Sam", null));

        assertTrue(lobby.rename(account("Rowan"), "Zed"));
        JSONObject packet = read(lobby, player);
        assertEquals(List.of("Zed", "Sam"), names(packet));
        assertEquals(Set.of("Zed"), packet.getJSONObject("discord").keySet());
        assertFalse("the same name again changes nothing", lobby.rename(account("Rowan"), "Zed"));
        assertFalse("an account the lobby does not have", lobby.rename(account("Nobody"), "Zed"));
    }

    /** A player who also watches from another tab is listed, and marked as the viewer in their own packets. */
    @Test
    public void aPlayerWatchingFromAnotherTabIsTheirOwnYou() {
        Lobby lobby = new Lobby();
        FakeSocket ann = join(lobby, "Ann", 1);
        FakeSocket bob = join(lobby, "Bob", 2);
        watch(lobby, watcher("Ann", null));

        read(lobby, ann);
        assertEquals(List.of("Ann"), names(ann.last()));
        assertEquals("Ann", ann.last().getJSONObject("watchers").getString("you"));
        assertFalse(bob.last().getJSONObject("watchers").has("you"));
    }

    @Test
    public void nobodyWatchingIsAnEmptyList() {
        Lobby lobby = new Lobby();
        JSONObject packet = read(lobby, join(lobby, "Ann", 1));
        assertEquals(List.of(), names(packet));
        assertEquals(0, unnamed(packet));
        assertEquals(0, packet.getInt("spectatorCount"));
    }
}
