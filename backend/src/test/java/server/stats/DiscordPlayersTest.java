package server.stats;

import static org.junit.Assert.assertEquals;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import server.accounts.Account;

/**
 * {@code DiscordPlayers}: every numbered player whose account is a Discord account, by number, with
 * their Discord ID, username and picture; Discord's default picture for an account with no avatar
 * or one whose stored hash is not a hash; nothing for a test account.
 */
public class DiscordPlayersTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ID = "80351110224678912";

    private GameStore store;

    @Before
    public void openStore() {
        store = GameStore.open(null);
    }

    @After
    public void closeStore() {
        store.close();
    }

    /** Discord's default picture for {@code id}: {@code (id >> 22) % 6}. */
    private static String defaultPicture(String id) {
        return "https://cdn.discordapp.com/embed/avatars/" + ((Long.parseUnsignedLong(id) >>> 22) % 6) + ".png";
    }

    @Test
    public void aStoredAvatarIsItsPicture() {
        assertEquals("https://cdn.discordapp.com/avatars/" + ID + "/a1b2c3.png?size=64",
                DiscordPlayers.avatarUrl(ID, "a1b2c3"));
        assertEquals("https://cdn.discordapp.com/avatars/" + ID + "/a_f00d.png?size=64",
                DiscordPlayers.avatarUrl(ID, "a_f00d"));
    }

    @Test
    public void noAvatarIsDiscordsDefaultPicture() {
        assertEquals(defaultPicture(ID), DiscordPlayers.avatarUrl(ID, null));
        assertEquals(defaultPicture("1"), DiscordPlayers.avatarUrl("1", null));
    }

    @Test
    public void aHashThatIsNoHashIsTheDefaultPicture() {
        for (String hash : new String[] { "", "../x", "a1?b", "a.png", "a b", "a1/b2" }) {
            assertEquals(hash, defaultPicture(ID), DiscordPlayers.avatarUrl(ID, hash));
        }
    }

    @Test
    public void anIdTooLongForANumberIsTheFirstDefaultPicture() {
        assertEquals("https://cdn.discordapp.com/embed/avatars/0.png",
                DiscordPlayers.avatarUrl("123456789012345678901234567890", null));
    }

    @Test
    public void theBodyListsDiscordPlayersByNumber() throws Exception {
        // Seats in order: a Discord account, a test account, a second Discord account.
        store.save(TestRecords.record("g1", 1_000_000L, GameRecord.LIBERAL_POLICIES,
                TestRecords.seats(ID, "test-ann", "222")));
        Map<String, Account> accounts = Map.of(
                ID, new Account(ID, "rowan.d", "a1b2c3", "Rowan"),
                "test-ann", new Account("test-ann", "test-ann", null, "Ann"),
                "222", new Account("222", "bo_b", null, null));

        JsonNode body = JSON.readTree(new DiscordPlayers(store, accounts::get).body());

        JsonNode players = body.get("players");
        assertEquals(2, players.size());
        assertEquals(1, players.get(0).get("number").asInt());
        assertEquals(ID, players.get(0).get("id").asText());
        assertEquals("rowan.d", players.get(0).get("username").asText());
        assertEquals(DiscordPlayers.avatarUrl(ID, "a1b2c3"), players.get(0).get("avatarUrl").asText());
        assertEquals(3, players.get(1).get("number").asInt());
        assertEquals("222", players.get(1).get("id").asText());
        assertEquals("bo_b", players.get(1).get("username").asText());
        assertEquals(defaultPicture("222"), players.get(1).get("avatarUrl").asText());
        assertEquals(4, players.get(0).size()); // number, id, username, avatarUrl and nothing else
    }

    @Test
    public void anAccountTheStoreLacksIsLeftOut() throws Exception {
        store.save(TestRecords.record("g1", 1_000_000L, GameRecord.LIBERAL_POLICIES, TestRecords.seats(ID)));
        assertEquals(DiscordPlayers.SIGNED_OUT, new DiscordPlayers(store, id -> null).body());
    }
}
