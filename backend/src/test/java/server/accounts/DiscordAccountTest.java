package server.accounts;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.util.List;
import java.util.Map;
import org.junit.Test;

/**
 * {@code DiscordAccount}: the Discord details of an account whose ID is a Discord ID and that has
 * a Discord username, with its picture, and Discord's default picture, which also stands for an
 * account with no avatar or one whose stored hash is not a hash; none for a test account.
 */
public class DiscordAccountTest {
    private static final String ID = "80351110224678912";
    /** Discord's default picture for {@link #ID}: (80351110224678912 >> 22) % 6 is 5. */
    private static final String ID_DEFAULT = "https://cdn.discordapp.com/embed/avatars/5.png";

    @Test
    public void aStoredAvatarIsItsPicture() {
        assertEquals("https://cdn.discordapp.com/avatars/" + ID + "/a1b2c3.png?size=64",
                DiscordAccount.avatarUrl(ID, "a1b2c3"));
        assertEquals("https://cdn.discordapp.com/avatars/" + ID + "/a_f00d.png?size=64",
                DiscordAccount.avatarUrl(ID, "a_f00d"));
    }

    @Test
    public void noAvatarIsDiscordsDefaultPicture() {
        assertEquals(ID_DEFAULT, DiscordAccount.defaultAvatarUrl(ID));
        assertEquals(ID_DEFAULT, DiscordAccount.avatarUrl(ID, null));
        assertEquals("https://cdn.discordapp.com/embed/avatars/0.png", DiscordAccount.avatarUrl("1", null));
    }

    @Test
    public void aHashThatIsNoHashIsTheDefaultPicture() {
        for (String hash : new String[] { "", "../x", "a1?b", "a.png", "a b", "a1/b2" }) {
            assertEquals(hash, ID_DEFAULT, DiscordAccount.avatarUrl(ID, hash));
        }
    }

    @Test
    public void anIdTooLongForANumberIsTheFirstDefaultPicture() {
        assertEquals("https://cdn.discordapp.com/embed/avatars/0.png",
                DiscordAccount.defaultAvatarUrl("123456789012345678901234567890"));
    }

    @Test
    public void aDiscordAccountHasItsDetails() {
        DiscordAccount rowan = DiscordAccount.of(new Account(ID, "rowan.d", "a1b2c3", "Rowan"));
        assertEquals(new DiscordAccount(ID, "rowan.d",
                "https://cdn.discordapp.com/avatars/" + ID + "/a1b2c3.png?size=64", ID_DEFAULT), rowan);
        // An account with no name yet has its Discord details all the same.
        assertEquals("bo_b", DiscordAccount.of(new Account("222", "bo_b", null, null)).username());
    }

    @Test
    public void aTestAccountOrOneWithNoDiscordUsernameHasNone() {
        for (Account account : List.of(new Account("test-ann", "test-ann", null, "Ann"),
                new Account("333", null, null, "Cy"), new Account("", "x", null, "X"))) {
            assertNull(account.id(), DiscordAccount.of(account));
        }
        assertNull(DiscordAccount.of(null));
    }

    @Test
    public void itsJsonHasTheFourFieldsInOrder() {
        Map<String, Object> json = new DiscordAccount(ID, "rowan.d", "a.png", "d.png").toJson();
        assertEquals(List.of("id", "username", "avatarUrl", "defaultAvatarUrl"), List.copyOf(json.keySet()));
        assertEquals(List.of(ID, "rowan.d", "a.png", "d.png"), List.copyOf(json.values()));
    }
}
