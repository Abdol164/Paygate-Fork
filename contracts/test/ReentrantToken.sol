// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title ReentrantToken (TEST-ONLY FIXTURE)
/// @notice Local Hardhat security-test fixture simulating an ERC-777-style callback hook
///         that attempts to re-enter target contracts during `transfer` or `transferFrom`.
///         Used exclusively in `test/attack-gallery.test.js` to verify ReentrancyGuard.
///         NEVER deployed to Aevum Testnet.
contract ReentrantToken is ERC20 {
    enum HookStage {
        None,
        OnTransferFrom,
        OnTransfer
    }

    uint8 private immutable _customDecimals;
    HookStage public hookStage;
    address public attackTarget;
    bytes public attackCalldata;
    bool private _inAttack;

    error ReentrantAttackBlocked(bytes revertData);

    constructor(uint8 decimals_) ERC20("Test Callback Token", "tHOOK") {
        _customDecimals = decimals_;
    }

    function decimals() public view override returns (uint8) {
        return _customDecimals;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function armAttack(HookStage stage, address target, bytes calldata data) external {
        hookStage = stage;
        attackTarget = target;
        attackCalldata = data;
    }

    function disarmAttack() external {
        hookStage = HookStage.None;
        attackTarget = address(0);
        delete attackCalldata;
    }

    function transferFrom(address from, address to, uint256 value) public override returns (bool) {
        bool ok = super.transferFrom(from, to, value);
        if (hookStage == HookStage.OnTransferFrom && !_inAttack && attackTarget != address(0)) {
            _executeReentry();
        }
        return ok;
    }

    function transfer(address to, uint256 value) public override returns (bool) {
        bool ok = super.transfer(to, value);
        if (hookStage == HookStage.OnTransfer && !_inAttack && attackTarget != address(0)) {
            _executeReentry();
        }
        return ok;
    }

    function _executeReentry() internal {
        _inAttack = true;
        (bool success, bytes memory returndata) = attackTarget.call(attackCalldata);
        _inAttack = false;
        if (!success) {
            revert ReentrantAttackBlocked(returndata);
        }
    }
}
