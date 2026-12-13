"""Check a candidate by replaying explicit legs and reservations against each trajectory."""

from .actions import Menu, World


def verify_commands(menu: Menu, world: World, commands, *, epoch_s=0, initial_count=0):
    crews = {c.id: c for c in menu.crews}
    locations = {c.id: c.node for c in menu.crews}
    available = {c.id: c.available_s for c in menu.crews}
    actions = {a.id: a for a in menu.actions}
    used = set()
    balance = menu.stock_ml
    for i, cmd in enumerate(commands):
        action = actions[cmd.action]
        crew = crews[cmd.crew]
        if cmd.action in used or action.required not in crew.capabilities:
            raise ValueError("ineligible or repeated action")
        if cmd.start_s < available[crew.id] or (
            i >= initial_count and cmd.start_s < epoch_s
        ):
            raise ValueError("crew conflict or future-information leakage")
        node = locations[crew.id]
        if cmd.start_s > available[crew.id] and node not in menu.safe_wait:
            raise ValueError("unsafe waiting")
        if (
            cmd.load_ml not in (action.load_ml, *action.alternate_loads_ml)
            or cmd.load_ml > crew.payload_ml
            or (cmd.load_ml and node != menu.depot_node)
        ):
            raise ValueError("invalid loading")
        balance -= cmd.load_ml
        if balance < 0:
            raise ValueError("stock conflict")
        cursor = cmd.start_s
        for leg in cmd.route:
            edge = menu.graph[leg.edge]
            if (
                edge.start != node
                or edge.mode != crew.mode
                or leg.arrive_s - leg.depart_s != edge.seconds
            ):
                raise ValueError("invalid traversal")
            if leg.depart_s < cursor or (
                leg.depart_s > cursor and node not in menu.safe_wait
            ):
                raise ValueError("invalid departure")
            restrictions = (
                *edge.closed,
                *((lo, hi) for key, lo, hi in world.closures if key == edge.id),
            )
            if any(leg.depart_s < hi and lo < leg.arrive_s for lo, hi in restrictions):
                raise ValueError("forbidden traversal")
            node, cursor = edge.end, leg.arrive_s
        if (
            node != cmd.target_node
            or node != action.target_node
            or node not in menu.safe_wait
        ):
            raise ValueError("inaccessible target")
        if cursor + action.duration_s != cmd.finish_s or cmd.finish_s > menu.horizon_s:
            raise ValueError("invalid completion")
        available[crew.id] = cmd.finish_s
        locations[crew.id] = node
        used.add(cmd.action)
