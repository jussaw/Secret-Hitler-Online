package server.stats;

import static org.junit.Assert.assertEquals;

import java.util.Map;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import server.accounts.Account;

/**
 * {@code DiscordPlayers}: every numbered player whose account is a Discord account, by number, with
 * their Discord ID, username and picture, and Discord's default picture
 * ({@code DiscordAccount}, whose own test holds the pictures' rules); nothing for a test account.
 */
public class DiscordPlayersTest {
    private static final String ID = "80351110224678912";
    /** Discord's default picture for {@link #ID}: (80351110224678912 >> 22) % 6 is 5. */
    private static final String ID_DEFAULT = "https://cdn.discordapp.com/embed/avatars/5.png";

    private GameStore store;

    @Before
    public void openStore() {
        store = GameStore.open(null);
    }

    @After
    public void closeStore() {
        store.close();
    }

    @Test
    public void theBodyListsDiscordPlayersByNumber() {
        // Seats in order: a Discord account (player 1), a test account (2), a second Discord account
        // (3), and one with no Discord username (4).
        store.save(TestRecords.record("g1", 1_000_000L, GameRecord.LIBERAL_POLICIES,
                TestRecords.seats(ID, "test-ann", "222", "333")));
        Map<String, Account> accounts = Map.of(
                ID, new Account(ID, "rowan.d", "a1b2c3", "Rowan"),
                "test-ann", new Account("test-ann", "test-ann", null, "Ann"),
                "222", new Account("222", "bo_b", null, null),
                "333", new Account("333", null, null, "Cy"));

        assertEquals("{\"players\":["
                + "{\"number\":1,\"id\":\"" + ID + "\",\"username\":\"rowan.d\","
                + "\"avatarUrl\":\"https://cdn.discordapp.com/avatars/" + ID + "/a1b2c3.png?size=64\","
                + "\"defaultAvatarUrl\":\"" + ID_DEFAULT + "\"},"
                + "{\"number\":3,\"id\":\"222\",\"username\":\"bo_b\","
                + "\"avatarUrl\":\"https://cdn.discordapp.com/embed/avatars/0.png\","
                + "\"defaultAvatarUrl\":\"https://cdn.discordapp.com/embed/avatars/0.png\"}]}",
                new DiscordPlayers(store, accounts::get).body());
    }

    @Test
    public void anAccountTheStoreLacksIsLeftOut() {
        store.save(TestRecords.record("g1", 1_000_000L, GameRecord.LIBERAL_POLICIES, TestRecords.seats(ID)));
        assertEquals(DiscordPlayers.SIGNED_OUT, new DiscordPlayers(store, id -> null).body());
    }
}
