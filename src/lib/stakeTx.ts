/**
 * Native SOL staking transactions, built in the app and signed by the user's
 * Seeker wallet. The stake account address is derived from the wallet + a seed,
 * so the wallet is the only signer (Mobile Wallet Adapter friendly).
 */
import {
  Authorized,
  Connection,
  Lockup,
  PublicKey,
  StakeProgram,
  Transaction,
} from "@solana/web3.js";

export const LAMPORTS_PER_SOL = 1_000_000_000;
/** Smallest stake the app offers, to keep the rent deposit worth it. */
export const MIN_STAKE_SOL = 0.01;

async function finish(connection: Connection, tx: Transaction, owner: PublicKey) {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.lastValidBlockHeight = lastValidBlockHeight;
  tx.feePayer = owner;
  return tx;
}

/** SOL locked as rent in a new stake account (returned when it is withdrawn). */
export async function stakeRentLamports(connection: Connection): Promise<number> {
  return connection.getMinimumBalanceForRentExemption(StakeProgram.space);
}

/** Creates a stake account holding `stakeLamports` (+ rent) and delegates it to `vote`. */
export async function buildStakeTx(
  connection: Connection,
  owner: PublicKey,
  vote: PublicKey,
  stakeLamports: number,
  rentLamports: number,
  seed = `stake:${Date.now().toString(36)}`
): Promise<{ tx: Transaction; stakeAccount: PublicKey }> {
  const stakeAccount = await PublicKey.createWithSeed(owner, seed, StakeProgram.programId);
  const tx = new Transaction();
  tx.add(
    StakeProgram.createAccountWithSeed({
      fromPubkey: owner,
      stakePubkey: stakeAccount,
      basePubkey: owner,
      seed,
      authorized: new Authorized(owner, owner),
      lockup: new Lockup(0, 0, PublicKey.default),
      lamports: stakeLamports + rentLamports,
    })
  );
  tx.add(StakeProgram.delegate({ stakePubkey: stakeAccount, authorizedPubkey: owner, votePubkey: vote }));
  return { tx: await finish(connection, tx, owner), stakeAccount };
}

/** Stops earning; the SOL can be withdrawn once the epoch ends. */
export async function buildUnstakeTx(connection: Connection, owner: PublicKey, stakeAccount: PublicKey) {
  const tx = new Transaction();
  tx.add(StakeProgram.deactivate({ stakePubkey: stakeAccount, authorizedPubkey: owner }));
  return finish(connection, tx, owner);
}

/** Moves everything in an inactive stake account (stake + rent) back to the wallet. */
export async function buildWithdrawTx(
  connection: Connection,
  owner: PublicKey,
  stakeAccount: PublicKey,
  lamports: number
) {
  const tx = new Transaction();
  tx.add(
    StakeProgram.withdraw({ stakePubkey: stakeAccount, authorizedPubkey: owner, toPubkey: owner, lamports })
  );
  return finish(connection, tx, owner);
}
