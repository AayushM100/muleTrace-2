"""Rebuild the synthetic FZ-2 fixture. No external records or random state."""
import csv
import json
from pathlib import Path


def generate():
    accounts, devices, beneficiaries, transfers = {}, {}, {}, []

    def send(tx, time, sender, receiver, amount, scenario, device=None):
        for node in (sender, receiver):
            if node != "ATM":
                accounts.setdefault(node, dict(account_id=node, label=0))
        row = dict(tx_id=tx, timestamp=time, from_account=sender, amount=amount, scenario=scenario)
        if receiver == "ATM":
            row["to_account"] = receiver
        else:
            ref = "BEN-" + receiver
            beneficiaries[ref] = dict(beneficiary_id=ref, account_id=receiver)
            row["beneficiary_id"] = ref
        device = device or "PHONE-" + sender
        devices[device, sender] = dict(account_id=sender, device_id=device)
        transfers.append(row)

    with Path(__file__).with_name("demo.csv").open(encoding="utf-8-sig") as f:
        for tx, a, b, v, t in list(csv.reader(f))[1:]:
            phone = "RING-1" if a in "ABC" else "RING-2" if a in "DEX" else None
            send(tx, t, a, b, int(v), "split_collect", phone)

    send("R01", "11:00", "V2", "HUB", 80000, "ring")
    for i in range(8):
        send(f"S{i}", f"11:0{i+1}", "HUB", f"F{i}", 10000, "ring", "CTRL")
        send(f"P{i}", f"11:{10+i:02}", f"F{i}", "POOL", 9500, "ring", "CTRL")
    send("R02", "11:18", "POOL", "RELAY", 74000, "ring", "CTRL")
    send("R03", "11:19", "RELAY", "HUB", 72000, "ring", "CTRL")
    send("R04", "11:21", "HUB", "ATM", 30000, "ring", "CTRL")
    for i in range(32):
        send(f"K{i}", f"{12+i//6:02}:{i%6}0", f"C{i%8}", "SHOP", 500+i*10, "kirana")
    send("K32", "18:00", "SHOP", "SUPPLIER", 8000, "kirana")
    send("SAL", "12:00", "EMPLOYER", "STAFF", 45000, "salary")
    send("RENT", "19:00", "STAFF", "OWNER", 15000, "salary")
    for i in range(6):
        send(f"G{i}", f"13:0{i}", f"PAL{i}", "TRIP", 1000, "group")
    send("G6", "17:00", "TRIP", "HOTEL", 6000, "group")
    send("MIX", "20:00", "V3", "MIXED", 10000, "mixed")
    accounts["MIXED"]["opening_balance"] = 6000
    send("OUT", "20:30", "MIXED", "ATM", 8000, "mixed")
    for node in [*'ABCDEX', 'HUB', 'POOL', 'RELAY', *(f'F{i}' for i in range(8))]:
        accounts[node]["label"] = 1
    return dict(accounts=list(accounts.values()), devices=list(devices.values()),
                beneficiaries=list(beneficiaries.values()), transfers=transfers)


if __name__ == "__main__":
    Path(__file__).with_name("synthetic.json").write_text(
        json.dumps(generate(), indent=2) + "\n", encoding="utf8", newline="\n")
