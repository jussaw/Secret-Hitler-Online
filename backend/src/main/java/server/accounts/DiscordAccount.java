package server.accounts;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * The Discord account a person signed in with, as the pages show it: a player's stats page
 * ({@code GET /api/stats/discord}, Phase 28) and the roster rows of the lobby and the game
 * ({@code discord} in their packets, #141). Its {@code id} is the Discord user ID, which their
 * profile's address holds, {@code avatarUrl} their picture, and {@code defaultAvatarUrl} Discord's
 * default picture for them, which a page falls back to when {@code avatarUrl} fails to load.
 */
public record DiscordAccount(String id, String username, String avatarUrl, String defaultAvatarUrl) {
    /** A Discord user ID (a snowflake): digits only. A test account's {@code test-…} is none. */
    private static final Pattern DISCORD_ID = Pattern.compile("[0-9]+");
    /** An avatar hash as Discord gives it: hex, with {@code a_} for an animated one. */
    private static final Pattern AVATAR_HASH = Pattern.compile("[A-Za-z0-9_]+");

    /**
     * The account's Discord details, or null for an account with none: one whose ID is no Discord
     * ID (a test account) or that has no Discord username. An account with no name yet has them.
     *
     * @param account an account, or null.
     */
    public static DiscordAccount of(Account account) {
        if (account == null || !DISCORD_ID.matcher(account.id()).matches() || account.discordUsername() == null) {
            return null;
        }
        return new DiscordAccount(account.id(), account.discordUsername(),
                avatarUrl(account.id(), account.discordAvatar()), defaultAvatarUrl(account.id()));
    }

    /** The details as a page reads them: {@code id}, {@code username}, {@code avatarUrl} and {@code defaultAvatarUrl}, in that order. */
    public Map<String, Object> toJson() {
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("id", id);
        json.put("username", username);
        json.put("avatarUrl", avatarUrl);
        json.put("defaultAvatarUrl", defaultAvatarUrl);
        return json;
    }

    /**
     * A Discord user's picture: their avatar as a 64px PNG (an animated one's first frame), or with
     * no avatar, or a stored value that is no avatar hash, {@link #defaultAvatarUrl}.
     *
     * @param id a Discord user ID.
     */
    static String avatarUrl(String id, String hash) {
        if (hash != null && AVATAR_HASH.matcher(hash).matches()) {
            return "https://cdn.discordapp.com/avatars/" + id + "/" + hash + ".png?size=64";
        }
        return defaultAvatarUrl(id);
    }

    /**
     * Discord's default picture for a user, {@code (id >> 22) % 6}, or the first for an ID too long
     * for 64 bits: the one rule for it, which the pages fall back to.
     *
     * @param id a Discord user ID.
     */
    static String defaultAvatarUrl(String id) {
        long index;
        try {
            index = (Long.parseUnsignedLong(id) >>> 22) % 6;
        } catch (NumberFormatException e) {
            index = 0;
        }
        return "https://cdn.discordapp.com/embed/avatars/" + index + ".png";
    }
}
