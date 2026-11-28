package com.kitchenledger.web.error;

/** The model answered, but not with usable recipe JSON. Carries the start of the answer so it can be fixed by hand. */
public class UnreadableReplyException extends RuntimeException {

    private final String reply;

    public UnreadableReplyException(String message, String reply) {
        super(message);
        this.reply = reply;
    }

    public String getReply() {
        return reply;
    }
}
